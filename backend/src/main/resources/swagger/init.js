// Configuration options: https://swagger.io/docs/open-source-tools/swagger-ui/usage/configuration/
"use strict";
SwaggerUIBundle({
  url: "/swagger/openapi.yaml",
  dom_id: "#swagger-ui",
  deepLinking: true,
  validatorUrl: null,
  queryConfigEnabled: false,
  persistAuthorization: false,
  withCredentials: true,
  requestInterceptor(request) {
    const target = new URL(request.url, window.location.origin);
    if (target.origin !== window.location.origin) {
      throw new Error("Only same-origin API requests are supported.");
    }
    const method = (request.method || "GET").toUpperCase();
    if (target.pathname.startsWith("/api/") &&
        !target.pathname.startsWith("/api/v1/external/") &&
        !["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)) {
      const csrf = document.cookie.split("; ").find((cookie) =>
        cookie.startsWith("XSRF-TOKEN="));
      if (csrf) {
        request.headers = request.headers || {};
        request.headers["X-XSRF-TOKEN"] = decodeURIComponent(csrf.slice("XSRF-TOKEN=".length));
      }
    }
    return request;
  },
});
