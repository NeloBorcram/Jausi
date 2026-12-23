"""Pure production proxy transaction and publication guard; never deploys by itself."""

import re
from production_proxy_plan import update_compose_file


def transition(original: bytes, enable: bool, *, persist, recreate, verify) -> None:
    candidate = update_compose_file(original.decode("utf-8"), enable).encode("utf-8")
    try:
        persist(candidate)
        recreate()
        verify(enable)
    except BaseException:
        # Even persistence failure may have happened after the atomic rename.
        try:
            persist(original)
            recreate()
            verify(not enable)
        except BaseException:
            raise RuntimeError("Proxy rollback failed; restore the private snapshot and inspect Caddy immediately") from None
        raise RuntimeError("Proxy transition failed and previous configuration was restored and verified") from None


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate_legacy(environment):
    # Reject alternate environment-driven configuration instead of attempting to
    # infer whether an active/migrated identity-backed app could safely lose its IdP.
    for key in environment:
        require(not key.startswith(("OIDC_", "SPRING_CONFIG_", "SPRING_SECURITY_OAUTH2_", "JAUSI_IDENTITY_"))
                and key not in {"SPRING_PROFILES_ACTIVE", "SPRING_PROFILES_INCLUDE",
                                "SPRING_APPLICATION_JSON", "JDK_JAVA_OPTIONS", "JAVA_TOOL_OPTIONS", "_JAVA_OPTIONS"},
                "Production application is not provably on default legacy configuration")


def validate_publication_gate(realm: dict, providers: list, client: dict, environment: dict) -> None:
    validate_legacy(environment)
    require(realm.get("realm") == "jausi"
            and realm.get("enabled") is True
            and realm.get("registrationAllowed") is False
            and realm.get("verifyEmail") is True
            and realm.get("sslRequired") == "all"
            and realm.get("bruteForceProtected") is True,
            "Production realm is not ready for closed-registration publication")
    require(isinstance(providers, list) and len(providers) == 1, "Unexpected identity providers")
    google, = providers
    config = google.get("config", {})
    require(google.get("alias") == "google"
            and google.get("providerId") == "google"
            and google.get("enabled") is False
            and google.get("trustEmail") is False
            and google.get("storeToken") is False
            and google.get("firstBrokerLoginFlowAlias") == "first broker login"
            and config.get("useJwksUrl") == "true"
            and config.get("defaultScope") == "openid profile email"
            and isinstance(config.get("clientId"), str)
            and re.fullmatch(r"[A-Za-z0-9._-]+\.apps\.googleusercontent\.com", config["clientId"]),
            "Google must be prepared and disabled with the reviewed broker configuration")
    require(client.get("clientId") == "jausi"
            and client.get("enabled") is True
            and client.get("protocol") == "openid-connect"
            and client.get("publicClient") is False
            and client.get("standardFlowEnabled") is True
            and client.get("implicitFlowEnabled") is False
            and client.get("directAccessGrantsEnabled") is False
            and client.get("serviceAccountsEnabled") is False
            and client.get("redirectUris") == ["https://app.jausi.at/login/oauth2/code/keycloak"]
            and client.get("webOrigins") == []
            and client.get("attributes", {}).get("pkce.code.challenge.method") == "S256",
            "Production OIDC client differs from the reviewed constraints")
