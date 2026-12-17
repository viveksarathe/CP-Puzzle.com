package com.cppuzzles;

import java.time.Clock;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.security.oauth2.core.*;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;

@SpringBootApplication
public class CpPuzzlesApplication {
    public static void main(String[] args) {
        SpringApplication.run(CpPuzzlesApplication.class, args);
    }

    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }

    @Bean
    WebMvcConfigurer cors(@Value("${app.web-origin}") String origin) {
        return new WebMvcConfigurer() {
            @Override
            public void addCorsMappings(CorsRegistry registry) {
                registry.addMapping("/api/**").allowedOrigins(origin)
                    .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
                    .allowedHeaders("Authorization", "Content-Type");
            }
        };
    }

    @Bean
    SecurityFilterChain security(HttpSecurity http, AccountSessions sessions,
                                 @Value("${app.web-origin}") String origin) throws Exception {
        return http.securityMatcher("/api/me", "/api/me/**")
            .cors(Customizer.withDefaults())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .csrf(csrf -> csrf.disable())
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/me/play/challenges", "/api/me/play/challenges/*/join",
                    "/api/me/play/puzzles/*/attempts").permitAll()
                .requestMatchers(HttpMethod.DELETE, "/api/me/session").permitAll()
                .anyRequest().authenticated())
            .exceptionHandling(errors -> errors.authenticationEntryPoint((request, response, failure) ->
                response.setStatus(401)))
            .addFilterBefore(new AccountSessionFilter(sessions, origin), BearerTokenAuthenticationFilter.class)
            .oauth2ResourceServer(oauth -> oauth.jwt(Customizer.withDefaults()))
            .build();
    }

    @Bean
    JwtDecoder jwtDecoder(@Value("${GOOGLE_CLIENT_ID:}") String audience) {
        var decoder = NimbusJwtDecoder.withJwkSetUri("https://www.googleapis.com/oauth2/v3/certs").build();
        var issuer = JwtValidators.createDefaultWithIssuer("https://accounts.google.com");
        decoder.setJwtValidator(token -> {
            var result = issuer.validate(token);
            if (result.hasErrors()) return result;
            return !audience.isBlank() && token.getAudience() != null && token.getAudience().contains(audience)
                && token.getExpiresAt() != null && token.getSubject() != null && !token.getSubject().isBlank()
                ? OAuth2TokenValidatorResult.success()
                : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "Invalid audience", null));
        });
        return decoder;
    }
}
