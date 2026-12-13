package at.jausi.support;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.regex.Pattern;

/**
 * Assertions on the Set-Cookie headers of the session cookie. A browser applies them in order, so
 * the last one of a response decides.
 */
public final class SessionCookies {
    private static final Pattern MAX_AGE = Pattern.compile("(?i);\\s*Max-Age=(-?\\d+)");

    private SessionCookies() {}

    public static List<String> of(ApiResponse response) {
        return response.headers().allValues("set-cookie").stream()
                .filter(header -> header.startsWith("SESSION="))
                .toList();
    }

    /** The response issues the cookie with Max-Age of 30 minutes, and the browser keeps it. */
    public static String assertValidFor30Minutes(ApiResponse response, ApiClient client) {
        assertThat(of(response)).as("session cookie of " + response).isNotEmpty();
        String cookie = of(response).getLast();
        assertThat(maxAge(cookie)).as("Max-Age of " + cookie).isEqualTo("1800");
        assertThat(cookie)
                .containsIgnoringCase("HttpOnly")
                .containsIgnoringCase("SameSite=Lax")
                .contains("Path=/");
        assertThat(client.cookies()).containsKey("SESSION");
        assertThat(cookie).startsWith("SESSION=" + client.cookies().get("SESSION") + ";");
        return cookie;
    }

    /** The response removes the cookie, and nothing in it issues the cookie again afterwards. */
    public static void assertRemoved(ApiResponse response, ApiClient client) {
        assertThat(of(response)).as("session cookie of " + response).isNotEmpty();
        assertThat(maxAge(of(response).getLast())).as("Max-Age of " + of(response)).isEqualTo("0");
        assertThat(client.cookies()).doesNotContainKey("SESSION");
    }

    /** The response may expire the cookie, but never issues or extends it. */
    public static void assertNotIssued(ApiResponse response) {
        assertThat(of(response))
                .as("session cookie of " + response)
                .allSatisfy(cookie -> assertThat(maxAge(cookie)).as(cookie).isEqualTo("0"));
    }

    private static String maxAge(String cookie) {
        var matcher = MAX_AGE.matcher(cookie);
        return matcher.find() ? matcher.group(1) : null;
    }
}
