package at.jausi.web;

import org.hibernate.exception.ConstraintViolationException;

/** Small helpers for checking user input and database errors. */
public final class Input {
    private Input() {}

    /**
     * Whether the text contains a C0 control character other than tab, line feed or carriage
     * return. NUL in particular cannot be stored in PostgreSQL text columns.
     */
    public static boolean hasControlCharacters(String text) {
        if (text == null) {
            return false;
        }
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c < 0x20 && c != '\t' && c != '\n' && c != '\r') {
                return true;
            }
        }
        return false;
    }

    /**
     * Whether the text contains a control character at all, including tab, line feed and carriage
     * return.
     */
    public static boolean hasControlOrLineBreak(String text) {
        return text != null && text.chars().anyMatch(c -> c < 0x20);
    }

    /** Whether a violated database constraint with this name is found in the cause chain. */
    public static boolean violatesConstraint(Throwable error, String constraintName) {
        for (Throwable t = error; t != null; t = t.getCause() == t ? null : t.getCause()) {
            if (t instanceof ConstraintViolationException violation
                    && constraintName.equals(violation.getConstraintName())) {
                return true;
            }
        }
        return false;
    }
}
