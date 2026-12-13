package at.jausi.web;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

/** An expected API error; {@link ApiExceptionHandler} turns it into the contract's error format. */
public class ApiException extends RuntimeException {
    private final HttpStatus status;
    private final String code;
    private final List<ApiError.FieldReason> fields;

    public ApiException(
            HttpStatus status, String code, String message, List<ApiError.FieldReason> fields) {
        super(message);
        this.status = status;
        this.code = code;
        this.fields = List.copyOf(fields);
    }

    /** 400 VALIDATION for a single field with a reason code from the contract. */
    public static ApiException validation(String field, String reason) {
        return new ApiException(
                HttpStatus.BAD_REQUEST,
                "VALIDATION",
                "Invalid input.",
                List.of(new ApiError.FieldReason(field, reason)));
    }

    public static ApiException conflict(String message) {
        return new ApiException(HttpStatus.CONFLICT, "CONFLICT", message, List.of());
    }

    /** 404 NOT_FOUND, also for resources of other accounts (docs/api.md). */
    public static ApiException notFound(String message) {
        return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", message, List.of());
    }

    /**
     * 429 TOO_MANY_ATTEMPTS for throttled password checks; the Retry-After header is added by the
     * caller.
     */
    public static ApiException tooManyAttempts() {
        return new ApiException(
                HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_ATTEMPTS", "Too many attempts.", List.of());
    }

    private ApiError body() {
        return ApiError.of(code, getMessage(), fields);
    }

    /** The response in the contract's error format. */
    public ResponseEntity<ApiError> toResponse() {
        return ResponseEntity.status(status).body(body());
    }

    /** The response with a Retry-After header (seconds). */
    public ResponseEntity<ApiError> toResponse(long retryAfterSeconds) {
        return ResponseEntity.status(status)
                .header("Retry-After", Long.toString(retryAfterSeconds))
                .body(body());
    }
}
