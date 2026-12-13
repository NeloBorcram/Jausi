package at.jausi.web;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

/**
 * Error body of the API contract: {@code {"error": {"code", "message"?, "fields"?}}}. Codes only;
 * {@code message} is an English hint for developers and never shown to users (ADR-0006).
 */
public record ApiError(Detail error) {
    public static ApiError of(String code, String message, List<FieldReason> fields) {
        return new ApiError(
                new Detail(code, message, fields == null || fields.isEmpty() ? null : fields));
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Detail(String code, String message, List<FieldReason> fields) {}

    /** Affected field and a reason code from the contract, e.g. REQUIRED or WRONG_PASSWORD. */
    public record FieldReason(String field, String reason) {}
}
