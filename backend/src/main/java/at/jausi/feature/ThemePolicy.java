package at.jausi.feature;

import at.jausi.web.ApiException;

import java.util.Set;

/** Only named, bundled themes are supported. Null means use the installation default. */
record ThemePolicy(String theme, String mode, long revision) {
    private static final Set<String> THEMES =
            Set.of("classic", "elegant", "light", "dark", "contrast", "system");
    static final long MAX_REVISION = 9_007_199_254_740_991L;

    ThemePolicy {
        if ((theme != null && !THEMES.contains(theme))
                || (!"DEFAULT".equals(mode) && !"ENFORCED".equals(mode))
                || (theme == null && "ENFORCED".equals(mode))
                || revision < 0
                || revision > MAX_REVISION) {
            throw ApiException.validation("other", "INVALID");
        }
    }
}
