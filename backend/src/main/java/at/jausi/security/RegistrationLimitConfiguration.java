package at.jausi.security;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Applies {@link RegistrationLimit} to registration requests. */
@Configuration
class RegistrationLimitConfiguration implements WebMvcConfigurer {
    private final RegistrationLimit registrationLimit;

    RegistrationLimitConfiguration(RegistrationLimit registrationLimit) {
        this.registrationLimit = registrationLimit;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(registrationLimit).addPathPatterns("/api/account");
    }
}
