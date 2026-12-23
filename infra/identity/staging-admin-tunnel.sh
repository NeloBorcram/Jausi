#!/usr/bin/env bash
# Temporary TLS proxy for a local SSH tunnel. Does not publish any ports.
# Keycloak reverse proxy guidance: https://www.keycloak.org/server/reverseproxy
set -euo pipefail

[[ $EUID -eq 0 && -t 0 ]] || { echo "Run as root in an interactive SSH terminal" >&2; exit 1; }
exec 9>/run/lock/jausi-release.lock
flock -n 9 || { echo "Release lock is busy" >&2; exit 1; }

host=auth-staging.jausi.at
proxy=jausi-staging-private-admin
caddy=jausi-netcup-caddy-1
keycloak=jausi-staging-identity-staging-keycloak-1
network=jausi-staging-edge
project() {
    docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$1"
}
[[ $(project "$keycloak") == jausi-staging-identity && $(project "$caddy") == jausi-netcup ]]
[[ $(docker inspect -f '{{.State.Running}}' "$keycloak") == true ]]
docker network inspect "$network" >/dev/null
if docker inspect "$proxy" >/dev/null 2>&1; then
    echo "Private proxy already exists; inspect and remove manually" >&2
    exit 1
fi

check_public() {
    local path status
    for path in /admin/ /realms/master/.well-known/openid-configuration; do
        status=$(curl --noproxy '*' -sS --max-time 10 -o /dev/null -w '%{http_code}' "https://$host$path")
        [[ $status == 404 ]] || { echo "Public admin isolation check failed" >&2; return 1; }
    done
}
check_public

data=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}' "$caddy")
[[ -n $data && -d $data/caddy/certificates ]]
mapfile -t certificates < <(find "$data/caddy/certificates" -type f -path "*/$host/$host.crt")
[[ ${#certificates[@]} -eq 1 ]] || { echo "Expected exactly one existing staging certificate" >&2; exit 1; }
cert=${certificates[0]}
key=${cert%.crt}.key
[[ -f $key && ! -L $cert && ! -L $key ]]
openssl x509 -in "$cert" -noout -checkhost "$host" -checkend 3600 >/dev/null
image=$(docker inspect -f '{{.Image}}' "$caddy")
work=$(mktemp -d)
container=
cleanup() {
    if [[ -n $container ]]; then docker rm -f "$container" >/dev/null 2>&1 || true; fi
    rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

cat > "$work/Caddyfile" <<'CADDY'
{
    admin off
    auto_https off
}
https://auth-staging.jausi.at {
    tls /run/tls/staging.crt /run/tls/staging.key
    @private path /admin /admin/* /realms/master /realms/master/* /resources/*
    handle @private {
        reverse_proxy staging-keycloak:8080 {
            header_up -Forwarded
            header_up X-Forwarded-Port 443
            header_up -X-Forwarded-Prefix
            header_up -X-Forwarded-Ssl
        }
    }
    handle {
        respond 404
    }
}
CADDY
container=$(docker run --pull=never --rm -d --name "$proxy" --network "$network" \
    --read-only --tmpfs /config --tmpfs /data \
    --cap-drop=ALL --cap-add=NET_BIND_SERVICE --security-opt=no-new-privileges \
    --mount "type=bind,src=$work/Caddyfile,dst=/etc/caddy/Caddyfile,readonly" \
    --mount "type=bind,src=$cert,dst=/run/tls/staging.crt,readonly" \
    --mount "type=bind,src=$key,dst=/run/tls/staging.key,readonly" \
    "$image" caddy run --config /etc/caddy/Caddyfile)
[[ -z $(docker port "$container") ]]
ip=$(docker inspect -f '{{(index .NetworkSettings.Networks "jausi-staging-edge").IPAddress}}' "$container")
[[ $ip =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]
ready=false
for attempt in {1..10}; do
    if curl --noproxy '*' -fsS --max-time 5 --resolve "$host:443:$ip" \
      "https://$host/realms/master/.well-known/openid-configuration" | \
      python3 -c 'import json,sys; assert json.load(sys.stdin)["issuer"] == "https://auth-staging.jausi.at/realms/master"'; then
        ready=true
        break
    fi
    sleep 1
done
[[ $ready == true ]]
check_public
printf 'Private proxy IP: %s\n' "$ip"
printf 'Forward local 127.0.0.1:443 to %s:443 using a second SSH session.\n' "$ip"
printf 'Use a separate browser profile with hostname mapped to 127.0.0.1 and normal TLS verification.\n'
read -r -p 'Press Enter to stop the private proxy and release lock. ' _
