package at.jausi.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** API responses name their language and tell caches that they depend on Accept-Language. */
@Configuration
class LanguageConfiguration implements WebMvcConfigurer {
    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(
                        new HandlerInterceptor() {
                            @Override
                            public boolean preHandle(
                                    HttpServletRequest request,
                                    HttpServletResponse response,
                                    Object handler) {
                                response.addHeader("Vary", "Accept-Language");
                                response.setHeader(
                                        "Content-Language",
                                        Language.fromAcceptLanguage(
                                                        request.getHeader("Accept-Language"))
                                                .tag());
                                return true;
                            }
                        })
                .addPathPatterns("/api/**");
    }
}
