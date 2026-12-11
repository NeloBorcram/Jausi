package at.jausi.web;

import java.text.Collator;
import java.util.Locale;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * Language of catalog names in API responses (ADR-0006), chosen by the Accept-Language header:
 * the first entry with a supported primary tag wins, quality values are ignored, default German.
 */
public enum Language {
    DE(Locale.GERMAN),
    EN(Locale.ENGLISH);

    private final Locale locale;

    Language(Locale locale) {
        this.locale = locale;
    }

    /** Language tag for Content-Language. */
    public String tag() {
        return locale.getLanguage();
    }

    /** Alphabetical order in this language, independent of the database or server locale. */
    public Collator collator() {
        return Collator.getInstance(locale);
    }

    /** Language for an Accept-Language header value; null, empty or unsupported means German. */
    public static Language fromAcceptLanguage(String header) {
        if (header == null) {
            return DE;
        }
        for (String entry : header.split(",")) {
            String range = entry.split(";", 2)[0].strip();
            String primary = range.split("-", 2)[0].toLowerCase(Locale.ROOT);
            for (Language language : values()) {
                if (language.tag().equals(primary)) {
                    return language;
                }
            }
        }
        return DE;
    }

    /** Language of the current HTTP request; German outside of a request. */
    public static Language current() {
        RequestAttributes attributes = RequestContextHolder.getRequestAttributes();
        if (attributes instanceof ServletRequestAttributes servlet) {
            return fromAcceptLanguage(servlet.getRequest().getHeader("Accept-Language"));
        }
        return DE;
    }
}
