package at.jausi.web;

import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.TypeMismatchException;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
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
    private static final Logger LOG = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler
    ResponseEntity<ApiError> handle(ApiException exception) {
        return exception.toResponse();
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

    /** Path variables that are not numbers or overflow, e.g. /api/recipes/abc: a client error, not a 500. */
    @ExceptionHandler
    ResponseEntity<ApiError> handle(TypeMismatchException exception) {
        return ResponseEntity.badRequest().body(ApiError.of("VALIDATION", null, null));
    }

    @ExceptionHandler
    ResponseEntity<ApiError> handle(NoResourceFoundException exception) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiError.of("NOT_FOUND", null, null));
    }

    /** Spring MVC's own errors (405, 415, missing parameter, ...) keep their status; the body uses the contract. */
    private static ResponseEntity<ApiError> handle(ErrorResponse exception) {
        int status = exception.getStatusCode().value();
        String code = switch (status) {
            case 401 -> "UNAUTHENTICATED";
            case 403 -> "FORBIDDEN";
            case 404 -> "NOT_FOUND";
            case 409 -> "CONFLICT";
            // Other client errors (405, 415, ...) have no own code in the contract; VALIDATION is the closest.
            default -> status >= 500 ? "INTERNAL" : "VALIDATION";
        };
        return ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON)
            .body(ApiError.of(code, null, null));
    }

    /** Anything unexpected: log it, answer a bare 500 INTERNAL as JSON whatever the Accept header says. */
    @ExceptionHandler
    ResponseEntity<ApiError> handle(Exception exception) throws Exception {
        if (exception instanceof AccessDeniedException || exception instanceof AuthenticationException) {
            throw exception; // left to Spring Security (401/403)
        }
        if (exception instanceof ErrorResponse errorResponse) {
            return handle(errorResponse);
        }
        if (exception instanceof AsyncRequestNotUsableException) {
            LOG.debug("Client closed the connection", exception);
            return null; // nothing can be written any more
        }
        LOG.error("Unexpected error", exception);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).contentType(MediaType.APPLICATION_JSON)
            .body(ApiError.of("INTERNAL", null, null));
    }
}
