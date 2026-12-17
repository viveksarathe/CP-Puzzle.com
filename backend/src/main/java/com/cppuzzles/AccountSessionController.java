package com.cppuzzles;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AccountSessionController {
    private final AccountSessions sessions;
    private final boolean secure;

    AccountSessionController(AccountSessions sessions, @Value("${app.web-origin}") String origin) {
        this.sessions = sessions;
        this.secure = origin.startsWith("https://");
    }

    @PostMapping("/api/me/session")
    ResponseEntity<Void> signIn(@AuthenticationPrincipal Jwt google, HttpServletRequest request) {
        if (google == null) return ResponseEntity.status(401).build();
        String token = sessions.create(google.getSubject(), AccountSessions.token(request));
        return cookie(token, AccountSessions.LIFETIME, request);
    }

    @DeleteMapping("/api/me/session")
    ResponseEntity<Void> signOut(HttpServletRequest request) {
        sessions.revoke(AccountSessions.token(request));
        return cookie("", Duration.ZERO, request);
    }

    private ResponseEntity<Void> cookie(String token, Duration lifetime, HttpServletRequest request) {
        var cookie = ResponseCookie.from(AccountSessions.COOKIE_NAME, token)
            .httpOnly(true).secure(secure || request.isSecure()).sameSite("Lax")
            .path("/api/me").maxAge(lifetime).build();
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie.toString()).build();
    }
}
