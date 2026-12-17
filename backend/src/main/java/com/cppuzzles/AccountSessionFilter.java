package com.cppuzzles;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

final class AccountSessionFilter extends OncePerRequestFilter {
    private final AccountSessions sessions;
    private final String origin;

    AccountSessionFilter(AccountSessions sessions, String origin) {
        this.sessions = sessions;
        // Browser Origin headers omit the trailing slash, even when WEB_ORIGIN includes one.
        this.origin = origin.strip().replaceFirst("/+$", "");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String method = request.getMethod();
        String token = AccountSessions.token(request);
        boolean bearer = request.getHeader(HttpHeaders.AUTHORIZATION) != null;
        boolean sessionEndpoint = request.getServletPath().equals("/api/me/session");
        boolean read = method.equals("GET") || method.equals("HEAD") || method.equals("OPTIONS");
        if (!read && (sessionEndpoint || !bearer) && !origin.equals(request.getHeader(HttpHeaders.ORIGIN))) {
            response.setStatus(403);
            return;
        }
        if (!bearer && !sessionEndpoint) {
            sessions.subject(token).ifPresent(subject -> {
                var context = SecurityContextHolder.createEmptyContext();
                context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(subject, null, List.of()));
                SecurityContextHolder.setContext(context);
            });
        }
        chain.doFilter(request, response);
    }
}
