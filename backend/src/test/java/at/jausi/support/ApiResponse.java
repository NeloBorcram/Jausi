package at.jausi.support;

import java.net.http.HttpHeaders;
import java.util.Locale;
import java.util.Optional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Status, headers and body of one HTTP response, with JSON helpers for the error format. */
public record ApiResponse(int status, HttpHeaders headers, String body) {
    private static final JsonMapper JSON = JsonMapper.builder().build();

    public JsonNode json() {
        return JSON.readTree(body == null || body.isBlank() ? "null" : body);
    }

    /** {@code error.code} of the error format in api/openapi.yaml, or an empty string. */
    public String errorCode() {
        return json().path("error").path("code").asString("");
    }

    /** True if {@code error.fields} contains an entry with this field and reason. */
    public boolean hasFieldError(String field, String reason) {
        for (JsonNode entry : json().path("error").path("fields")) {
            if (field.equals(entry.path("field").asString(""))
                    && reason.equals(entry.path("reason").asString(""))) {
                return true;
            }
        }
        return false;
    }

    /** The raw Set-Cookie header for the named cookie, if the response sets it. */
    public Optional<String> setCookie(String name) {
        return headers.allValues("set-cookie").stream()
                .filter(header -> header.startsWith(name + "="))
                .findFirst();
    }

    /** Raw Set-Cookie headers of all cookies except the CSRF cookie. */
    public java.util.List<String> nonCsrfSetCookies() {
        return headers.allValues("set-cookie").stream()
                .filter(header ->
                        !header.toUpperCase(Locale.ROOT).startsWith(ApiClient.CSRF_COOKIE + "="))
                .toList();
    }

    @Override
    public String toString() {
        return status + " " + body;
    }
}
