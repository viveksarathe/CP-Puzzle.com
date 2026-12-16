package com.cppuzzles;

import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class ProfileController {
    record Profile(String username, String displayName) {}
    record Account(Profile profile) {}
    record CreateProfile(String username) {}
    record UpdateProfile(String displayName) {}

    private final JdbcClient jdbc;

    ProfileController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/api/me")
    Account me(@AuthenticationPrincipal Jwt token) {
        return new Account(findBySubject(token.getSubject()));
    }

    @PostMapping("/api/me/profile")
    Profile create(@AuthenticationPrincipal Jwt token, @RequestBody CreateProfile request) {
        String username = request.username() == null ? "" : request.username().strip();
        if (!username.matches("[A-Za-z0-9_]{3,20}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use 3–20 letters, numbers, or underscores.");
        }
        jdbc.sql("""
            INSERT INTO players (player_id, google_subject, username, display_name)
            VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING
            """).params(UUID.randomUUID(), token.getSubject(), username, username).update();
        Profile profile = findBySubject(token.getSubject());
        if (profile == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "That username is taken.");
        return profile;
    }

    @PatchMapping("/api/me/profile")
    Profile update(@AuthenticationPrincipal Jwt token, @RequestBody UpdateProfile request) {
        String name = request.displayName() == null ? "" : request.displayName().strip();
        if (name.isEmpty() || name.length() > 40 || name.codePoints().anyMatch(Character::isISOControl)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a display name between 1 and 40 characters.");
        }
        return jdbc.sql("""
            UPDATE players SET display_name = ? WHERE google_subject = ?
            RETURNING username, display_name
            """).params(name, token.getSubject()).query(Profile.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Create your profile first."));
    }

    @GetMapping("/api/profiles/{username}")
    Profile profile(@PathVariable String username) {
        return jdbc.sql("SELECT username, display_name FROM players WHERE lower(username) = lower(?)")
            .param(username).query(Profile.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Profile not found."));
    }

    private Profile findBySubject(String subject) {
        return jdbc.sql("SELECT username, display_name FROM players WHERE google_subject = ?")
            .param(subject).query(Profile.class).optional().orElse(null);
    }
}
