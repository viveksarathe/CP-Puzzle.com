package com.cppuzzles;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AccountSessions {
    static final String COOKIE_NAME = "cp_puzzles_session";
    static final Duration LIFETIME = Duration.ofDays(30);
    private final JdbcClient jdbc;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    AccountSessions(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional
    public String create(String subject, String previousToken) {
        var now = OffsetDateTime.now(clock);
        jdbc.sql("DELETE FROM account_sessions WHERE expires_at <= ?")
            .param(now).update();
        revoke(previousToken);
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        jdbc.sql("INSERT INTO account_sessions (token_hash, google_subject, expires_at) VALUES (?, ?, ?)")
            .params(hash(token), subject, now.plus(LIFETIME)).update();
        return token;
    }

    Optional<String> subject(String token) {
        if (token == null) return Optional.empty();
        return jdbc.sql("SELECT google_subject FROM account_sessions WHERE token_hash = ? AND expires_at > ?")
            .params(hash(token), OffsetDateTime.now(clock)).query(String.class).optional();
    }

    void revoke(String token) {
        if (token != null) {
            jdbc.sql("DELETE FROM account_sessions WHERE token_hash = ?").param(hash(token)).update();
        }
    }

    static String token(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) return null;
        for (Cookie cookie : cookies) {
            if (COOKIE_NAME.equals(cookie.getName()) && cookie.getValue().matches("[A-Za-z0-9_-]{43}")) {
                return cookie.getValue();
            }
        }
        return null;
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }
}
