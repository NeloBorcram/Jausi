<#-- Retain Keycloak's registrationLayout; only customize its footer hook.
     https://www.keycloak.org/ui-customization/themes -->
<#macro content>
    <nav class="jausi-footer" aria-label="${msg("jausiLegal")}">
        <a href="https://app.jausi.at/privacy">${msg("jausiPrivacy")}</a>
        <a href="https://app.jausi.at/imprint">${msg("jausiImprint")}</a>
    </nav>
</#macro>
