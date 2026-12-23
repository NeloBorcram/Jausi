"""Model-level proof that the opt-in app edge never changes another service."""
from copy import deepcopy


def require(condition):
    if not condition:
        raise ValueError("Unexpected application-to-Identity network configuration")


def attachments(service, expected):
    networks = service["networks"]
    require(isinstance(networks, dict) and set(networks) == expected
            and all(value in (None, {}) for value in networks.values()))


def external_network(network, name):
    require(isinstance(network, dict))
    value = network.copy()
    # Compose emits absent IPAM config as an empty object in some versions.
    if value.get("ipam") == {}:
        value.pop("ipam")
    require(value == {"name": name, "external": True})


def validate_app_edge(before: dict, after: dict, environment: str) -> None:
    try:
        services = before["services"]
        networks = before["networks"]
        require(networks["database"]["internal"] is True)
        attachments(services["postgres"], {"database"})
        if environment == "production":
            require(before["name"] == "jausi-netcup")
            require(set(services) == {"app", "postgres", "caddy"})
            require(set(networks) == {"frontend", "database", "staging-edge", "production-identity-edge"})
            attachments(services["app"], {"frontend", "database"})
            attachments(services["caddy"], {"frontend", "staging-edge", "production-identity-edge"})
            external_network(networks["production-identity-edge"], "jausi-production-edge")
            external_network(networks["staging-edge"], "jausi-staging-edge")
            candidate = deepcopy(after)
            attachment = candidate["services"]["app"]["networks"].pop("production-identity-edge")
            require(attachment in (None, {}) and candidate == before)
        elif environment == "staging":
            require(before["name"] == "jausi-staging" and set(services) == {"staging-app", "postgres"})
            require(set(networks) == {"edge", "database"})
            attachments(services["staging-app"], {"edge", "database"})
            external_network(networks["edge"], "jausi-staging-edge")
            require(after == before)
        else:
            raise ValueError("Unsupported Identity environment")
    except (KeyError, TypeError, AttributeError) as exc:
        raise ValueError("Malformed application-to-Identity Compose model") from exc
