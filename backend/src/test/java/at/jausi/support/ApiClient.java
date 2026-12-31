package at.jausi.support;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;
import tools.jackson.databind.json.JsonMapper;

/**
 * HTTP client for one browser: keeps its own cookies (session and CSRF) like a browser does.
 * Mutating requests send the CSRF token from cookie XSRF-TOKEN in header X-XSRF-TOKEN
 * (docs/api.md). Uses its own cookie jar so that Secure cookies also work against the plain-HTTP
 * test server.
 */
public final class ApiClient {
    public static final String CSRF_COOKIE = "XSRF-TOKEN";
    public static final String CSRF_HEADER = "X-XSRF-TOKEN";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final HttpClient http =
            HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build();
    private final String baseUrl;
    private final Map<String, String> cookies = new LinkedHashMap<>();
    private final Map<String, String> extraHeaders = new LinkedHashMap<>();

    public ApiClient(int port) {
        this.baseUrl = "http://localhost:" + port;
    }

    /**
     * A second browser that starts with a copy of this client's cookies (e.g. a stolen or old
     * session).
     */
    public ApiClient copy() {
        ApiClient copy = new ApiClient(URI.create(baseUrl).getPort());
        copy.cookies.putAll(cookies);
        return copy;
    }

    /**
     * Sends this header with every following request, e.g. Accept-Language like a browser (#180).
     */
    public ApiClient header(String name, String value) {
        extraHeaders.put(name, value);
        return this;
    }

    /** Stops sending a header set with {@link #header}. */
    public ApiClient removeHeader(String name) {
        extraHeaders.remove(name);
        return this;
    }

    /** Seeds an already authenticated synthetic browser session, without a real OIDC login. */
    public ApiClient cookie(String name, String value) {
        cookies.put(name, value);
        return this;
    }

    public Map<String, String> cookies() {
        return Map.copyOf(cookies);
    }

    public ApiResponse get(String path) {
        return send("GET", path, null, false);
    }

    public ApiResponse post(String path, Object body) {
        return send("POST", path, body, true);
    }

    public ApiResponse put(String path, Object body) {
        return send("PUT", path, body, true);
    }

    public ApiResponse delete(String path) {
        return send("DELETE", path, null, true);
    }

    public ApiResponse delete(String path, Object body) {
        return send("DELETE", path, body, true);
    }

    /** Sends a request; with {@code withCsrf} false a mutating request omits the CSRF header. */
    public ApiResponse send(String method, String path, Object body, boolean withCsrf) {
        HttpRequest.Builder request =
                HttpRequest.newBuilder(URI.create(baseUrl + path))
                        .header(
                                "Accept",
                                path.startsWith("/api/")
                                        ? "application/json"
                                        : "text/html,*/*;q=0.8");
        if (body != null) {
            request.header("Content-Type", "application/json")
                    .method(
                            method,
                            HttpRequest.BodyPublishers.ofString(
                                    body instanceof String text
                                            ? text
                                            : JSON.writeValueAsString(body)));
        } else {
            request.method(method, HttpRequest.BodyPublishers.noBody());
        }
        if (withCsrf) {
            String token = csrfToken();
            if (token != null) {
                request.header(CSRF_HEADER, token);
            }
        }
        return execute(request);
    }

    /**
     * Sends exactly these bytes as JSON body with the CSRF header. With {@code chunked} the request
     * has no Content-Length header and uses chunked transfer encoding.
     */
    public ApiResponse sendBytes(String method, String path, byte[] body, boolean chunked) {
        HttpRequest.BodyPublisher publisher =
                chunked
                        ? HttpRequest.BodyPublishers.ofInputStream(
                                () -> new ByteArrayInputStream(body))
                        : HttpRequest.BodyPublishers.ofByteArray(body);
        HttpRequest.Builder request =
                HttpRequest.newBuilder(URI.create(baseUrl + path))
                        .version(HttpClient.Version.HTTP_1_1)
                        .header("Accept", "application/json")
                        .header("Content-Type", "application/json")
                        .method(method, publisher);
        String token = csrfToken();
        if (token != null) {
            request.header(CSRF_HEADER, token);
        }
        return execute(request);
    }

    /**
     * Current CSRF token; fetches one with a safe request if the jar has none (e.g. after login).
     */
    public String csrfToken() {
        if (!cookies.containsKey(CSRF_COOKIE)) {
            get("/api/session");
        }
        if (!cookies.containsKey(CSRF_COOKIE)) {
            get("/");
        }
        return cookies.get(CSRF_COOKIE);
    }

    private ApiResponse execute(HttpRequest.Builder request) {
        extraHeaders.forEach(request::header);
        if (!cookies.isEmpty()) {
            request.header(
                    "Cookie",
                    cookies.entrySet().stream()
                            .map(cookie -> cookie.getKey() + "=" + cookie.getValue())
                            .collect(Collectors.joining("; ")));
        }
        try {
            HttpResponse<String> response =
                    http.send(request.build(), HttpResponse.BodyHandlers.ofString());
            response.headers().allValues("set-cookie").forEach(this::store);
            return new ApiResponse(response.statusCode(), response.headers(), response.body());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }

    private void store(String setCookie) {
        String[] parts = setCookie.split(";");
        int equals = parts[0].indexOf('=');
        if (equals <= 0) {
            return;
        }
        String name = parts[0].substring(0, equals).strip();
        String value = parts[0].substring(equals + 1).strip();
        boolean expired = value.isEmpty();
        for (int i = 1; i < parts.length; i++) {
            String attribute = parts[i].strip().toLowerCase(java.util.Locale.ROOT);
            if (attribute.equals("max-age=0")
                    || attribute.startsWith("expires=thu, 01 jan 1970")
                    || attribute.startsWith("expires=thu, 01-jan-1970")) {
                expired = true;
            }
        }
        if (expired) {
            cookies.remove(name);
        } else {
            cookies.put(name, value);
        }
    }
}
