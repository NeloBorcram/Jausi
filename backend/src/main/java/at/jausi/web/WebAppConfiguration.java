package at.jausi.web;

import java.io.IOException;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.util.StringUtils;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Serves the bundled web app. Paths without a file extension outside /api are routes of the Vue
 * router and get index.html, so direct links and reloads work.
 */
@Configuration
class WebAppConfiguration implements WebMvcConfigurer {
    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/")
                .resourceChain(false)
                .addResolver(new WebAppResourceResolver());
    }

    private static final class WebAppResourceResolver extends PathResourceResolver {
        @Override
        protected Resource getResource(String resourcePath, Resource location) throws IOException {
            Resource resource = super.getResource(resourcePath, location);
            if (resource != null
                    || isServerPath(resourcePath)
                    || StringUtils.getFilenameExtension(resourcePath) != null) {
                return resource;
            }
            return super.getResource("index.html", location);
        }

        private static boolean isServerPath(String path) {
            return path.equals("api")
                    || path.startsWith("api/")
                    || path.equals("swagger")
                    || path.startsWith("swagger/")
                    || path.equals("webjars")
                    || path.startsWith("webjars/")
                    || path.startsWith("oauth2/")
                    || path.startsWith("login/oauth2/");
        }
    }
}
