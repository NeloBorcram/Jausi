<#-- Retain Keycloak's registrationLayout; only customize its footer hook.
     https://www.keycloak.org/ui-customization/themes
     The configured host is deployment-owned and allowlisted, not taken from redirects. -->
<#macro content>
    <#assign appHost = properties.jausiAppHost!"">
    <#if (pageId!"") == "login" && ((client.clientId)!"") == "jausi"
        && (appHost == "app-staging.jausi.at" || appHost == "app.jausi.at")>
        <div class="jausi-migration">
            <a href="https://${appHost}/login?migration=1">${msg("jausiMigrate")}</a>
        </div>
    </#if>
    <nav class="jausi-footer" aria-label="${msg("jausiLegal")}">
        <a href="https://app.jausi.at/privacy">${msg("jausiPrivacy")}</a>
        <a href="https://app.jausi.at/imprint">${msg("jausiImprint")}</a>
    </nav>
</#macro>
