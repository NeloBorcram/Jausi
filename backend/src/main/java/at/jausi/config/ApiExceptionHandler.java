package at.jausi.config;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * Maps errors of all controllers to the error format of api/openapi.yaml.
 * Bean Validation constraints carry the contract's reason code as message,
 * e.g. {@code @NotBlank(message = "REQUIRED")}.
 */
@RestControllerAdvice
class ApiExceptionHandler {
    @ExceptionHandler
    ResponseEntity<ApiError> handle(ApiException exception) {
        return ResponseEntity.status(exception.status()).body(exception.body());
    }

    @ExceptionHandler
    ResponseEntity<ApiError> handle(MethodArgumentNotValidException exception) {
        List<ApiError.FieldReason> fields = exception.getBindingResult().getFieldErrors().stream()
            .map(error -> new ApiError.FieldReason(error.getField(), error.getDefaultMessage()))
            .distinct()
            .toList();
        return ResponseEntity.badRequest().body(ApiError.of("VALIDATION", "Invalid input.", fields));
    }

    @ExceptionHandler
    ResponseEntity<ApiError> handle(HttpMessageNotReadableException exception) {
        return ResponseEntity.badRequest().body(ApiError.of("VALIDATION", "Malformed request body.", null));
    }

    @ExceptionHandler
    ResponseEntity<ApiError> handle(NoResourceFoundException exception) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiError.of("NOT_FOUND", null, null));
    }
}
