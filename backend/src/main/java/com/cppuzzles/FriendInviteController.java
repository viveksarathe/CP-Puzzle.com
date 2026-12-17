package com.cppuzzles;

import static org.springframework.http.HttpStatus.*;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import java.security.Principal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/me/friend-invites")
class FriendInviteController {
    record Request(String username, ChallengeService.Difficulty difficulty, int durationMinutes, Integer puzzleCount) {}
    record Invite(UUID id, String username, String displayName, String direction, String status,
                  String difficulty, int durationMinutes, int puzzleCount, OffsetDateTime expiresAt, String code) {}
    record Opponent(String username, String displayName, String difficulty, int durationMinutes, int puzzleCount) {}
    record Inbox(List<Invite> invites, List<Opponent> recent) {}
    record Invitation(UUID sender, UUID recipient, String status, String difficulty, int minutes, int puzzleCount, OffsetDateTime expiresAt) {}

    private static final String INVITES = """
        SELECT i.invite_id AS id, p.username, p.display_name,
               CASE WHEN i.sender_id = :player THEN 'SENT' ELSE 'RECEIVED' END AS direction,
               CASE
                   WHEN i.status = 'PENDING' AND i.expires_at <= :now THEN 'EXPIRED'
                   WHEN i.status = 'ACCEPTED' AND EXISTS (
                       SELECT 1 FROM challenge_players cp
                       WHERE cp.challenge_id = c.challenge_id AND cp.resume_until <= :now
                         AND (c.ends_at IS NULL OR cp.resume_until < c.ends_at)
                   ) THEN 'CANCELLED'
                   WHEN i.status = 'ACCEPTED' AND c.ends_at <= :now THEN 'FINISHED'
                   WHEN i.status = 'ACCEPTED' AND c.starts_at IS NULL AND c.invite_expires_at <= :now THEN 'EXPIRED'
                   ELSE i.status
               END AS status,
               i.difficulty, i.duration_minutes, i.puzzle_count, i.expires_at, c.code
        FROM friend_invites i
        JOIN players p ON p.player_id = CASE WHEN i.sender_id = :player THEN i.recipient_id ELSE i.sender_id END
        LEFT JOIN challenges c USING (challenge_id)
        WHERE (i.sender_id = :player OR i.recipient_id = :player)
        """;

    private final JdbcClient jdbc;
    private final ChallengeService challenges;
    private final Clock clock;

    FriendInviteController(JdbcClient jdbc, ChallengeService challenges, Clock clock) {
        this.jdbc = jdbc;
        this.challenges = challenges;
        this.clock = clock;
    }

    @GetMapping
    Inbox list(Principal user) {
        UUID player = playerId(user);
        var now = now();
        var invites = jdbc.sql(INVITES + """
            AND (i.created_at > :now - interval '1 day' OR
                 (i.status = 'ACCEPTED' AND c.invite_expires_at > :now AND c.ends_at IS NULL))
            ORDER BY (i.status = 'PENDING' AND i.expires_at > :now) DESC, i.created_at DESC LIMIT 30
            """).param("player", player).param("now", now).query(Invite.class).list();
        var recent = jdbc.sql("""
            SELECT username, display_name, difficulty, duration_minutes, puzzle_count FROM (
                SELECT DISTINCT ON (p.player_id) p.username, p.display_name, i.difficulty, i.duration_minutes, i.puzzle_count, c.ends_at
                FROM friend_invites i JOIN challenges c USING (challenge_id)
                JOIN players p ON p.player_id = CASE WHEN i.sender_id = :player THEN i.recipient_id ELSE i.sender_id END
                WHERE (i.sender_id = :player OR i.recipient_id = :player) AND c.ends_at <= :now
                AND NOT EXISTS (
                    SELECT 1 FROM challenge_players cp WHERE cp.challenge_id = c.challenge_id AND cp.resume_until < c.ends_at
                )
                ORDER BY p.player_id, c.ends_at DESC
            ) completed ORDER BY ends_at DESC LIMIT 8
            """).param("player", player).param("now", now).query(Opponent.class).list();
        return new Inbox(invites, recent);
    }

    @PostMapping
    @Transactional
    Invite send(Principal user, @RequestBody Request request) {
        UUID sender = playerId(user);
        var username = request.username();
        int minutes = request.durationMinutes();
        int puzzleCount = ChallengeService.validatePuzzleCount(request.puzzleCount());
        if (username == null || !username.matches("[A-Za-z0-9_]{3,20}") ||
            request.difficulty() == null || (minutes != 3 && minutes != 5 && minutes != 10)) {
            throw new ResponseStatusException(BAD_REQUEST, "Choose a player, difficulty, and match duration.");
        }
        UUID recipient = jdbc.sql("SELECT player_id FROM players WHERE lower(username) = lower(?)")
            .param(username).query(UUID.class).optional()
            .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Player not found."));
        if (sender.equals(recipient)) throw new ResponseStatusException(BAD_REQUEST, "Choose another player.");
        var now = now();
        jdbc.sql("""
            UPDATE friend_invites SET status = 'EXPIRED' WHERE status = 'PENDING' AND expires_at <= ?
            AND ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
            """).params(now, sender, recipient, recipient, sender).update();
        UUID id = UUID.randomUUID();
        int inserted = jdbc.sql("""
            INSERT INTO friend_invites (invite_id, sender_id, recipient_id, difficulty, duration_minutes, puzzle_count, status, created_at, expires_at)
            VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?) ON CONFLICT DO NOTHING
            """).params(id, sender, recipient, request.difficulty().name(), minutes, puzzleCount, now, now.plusMinutes(10)).update();
        if (inserted == 0) throw new ResponseStatusException(CONFLICT, "You already have a pending invite with this player.");
        return view(id, sender, now);
    }

    @PostMapping("/{id}/{action}")
    @Transactional
    Invite respond(@PathVariable UUID id, @PathVariable String action, Principal user) {
        UUID player = playerId(user);
        var invite = jdbc.sql("""
            SELECT sender_id, recipient_id, status, difficulty, duration_minutes, puzzle_count, expires_at
            FROM friend_invites WHERE invite_id = ? FOR UPDATE
            """).param(id).query((rs, row) -> new Invitation(rs.getObject(1, UUID.class),
                rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4), rs.getInt(5), rs.getInt(6),
                rs.getObject(7, OffsetDateTime.class))).optional()
            .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Invite not found."));
        String status = switch (action) {
            case "accept" -> player.equals(invite.recipient()) ? "ACCEPTED" : null;
            case "decline" -> player.equals(invite.recipient()) ? "DECLINED" : null;
            case "cancel" -> player.equals(invite.sender()) ? "CANCELLED" : null;
            default -> null;
        };
        if (status == null) throw new ResponseStatusException(NOT_FOUND, "Invite action not available.");
        var now = now();
        if (status.equals(invite.status())) return view(id, player, now);
        if (!invite.status().equals("PENDING") || !now.isBefore(invite.expiresAt())) {
            throw new ResponseStatusException(CONFLICT, "This invite is no longer pending.");
        }
        if (status.equals("ACCEPTED")) {
            var match = challenges.createPrivate(invite.sender(), invite.recipient(),
                ChallengeService.Difficulty.valueOf(invite.difficulty()), invite.minutes(), invite.puzzleCount());
            jdbc.sql("UPDATE friend_invites SET status = ?, challenge_id = ? WHERE invite_id = ?")
                .params(status, match.id(), id).update();
        } else {
            jdbc.sql("UPDATE friend_invites SET status = ? WHERE invite_id = ?").params(status, id).update();
        }
        return view(id, player, now);
    }

    private Invite view(UUID id, UUID player, OffsetDateTime now) {
        return jdbc.sql(INVITES + " AND i.invite_id = :id").param("id", id).param("player", player)
            .param("now", now).query(Invite.class).single();
    }

    private UUID playerId(Principal user) {
        return jdbc.sql("SELECT player_id FROM players WHERE google_subject = ?")
            .param(user.getName()).query(UUID.class).optional()
            .orElseThrow(() -> new ResponseStatusException(FORBIDDEN, "Create your profile to invite friends."));
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }
}
