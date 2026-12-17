package com.cppuzzles;

import static com.cppuzzles.PuzzleModels.*;

import com.cppuzzles.ChallengeService.Difficulty;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

@Repository
class ChallengeRepository {
    record Match(UUID id, String code, Instant expiry, Instant start, Instant end,
                 Difficulty difficulty, int durationMinutes, int puzzleCount, boolean pointsScoring) {}
    record Player(int slot, String hash, boolean ready, String subject, String username) {}
    record Pinned(int position, String puzzleId, int version) {}
    record SavedAttempt(int position, Answer answer, Verdict verdict) {}
    record ScoringCounts(int slot, String difficulty, int solved, int firstSolves, int missed) {}

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    ChallengeRepository(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    void create(Match match, Instant now) {
        jdbc.sql("""
            INSERT INTO challenges (challenge_id, code, created_at, invite_expires_at, difficulty, duration_minutes, puzzle_count, points_scoring)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """).params(match.id(), match.code(), timestamp(now), timestamp(match.expiry()),
                match.difficulty().name(), match.durationMinutes(), match.puzzleCount(), match.pointsScoring()).update();
    }

    void pinPack(UUID matchId, List<Summary> pack) {
        jdbc.sql("DELETE FROM challenge_puzzles WHERE challenge_id = ?").param(matchId).update();
        for (int i = 0; i < pack.size(); i++) {
            Summary puzzle = pack.get(i);
            jdbc.sql("INSERT INTO challenge_puzzles VALUES (?, ?, ?, ?)")
                .params(matchId, i + 1, puzzle.id(), puzzle.version()).update();
        }
    }

    Set<String> previouslySolved(UUID matchId) {
        return Set.copyOf(jdbc.sql("""
            WITH participants AS (
                SELECT cp.guest_id, COALESCE(p.google_subject, cp.history_google_subject) AS subject
                FROM challenge_players cp LEFT JOIN players p USING (player_id)
                WHERE cp.challenge_id = :matchId
            ), previous_slots AS (
                SELECT cp.challenge_id, cp.slot FROM participants here
                JOIN challenge_players cp ON cp.guest_id = here.guest_id OR cp.history_google_subject = here.subject
                UNION
                SELECT cp.challenge_id, cp.slot FROM participants here
                JOIN players p ON p.google_subject = here.subject
                JOIN challenge_players cp USING (player_id)
            ), practice_keys AS (
                SELECT 'guest:' || CAST(guest_id AS text) AS player_key FROM participants
                UNION
                SELECT 'account:' || subject FROM participants
            )
            SELECT ps.puzzle_id FROM practice_solves ps JOIN practice_keys USING (player_key)
            UNION
            SELECT pp.puzzle_id FROM previous_slots h
            JOIN challenge_attempts a USING (challenge_id, slot)
            JOIN challenge_puzzles pp USING (challenge_id, position)
            WHERE h.challenge_id <> :matchId AND a.verdict = 'CORRECT'
            """).param("matchId", matchId).query(String.class).list());
    }

    Optional<Match> lock(String code) {
        return jdbc.sql("SELECT * FROM challenges WHERE code = ? FOR UPDATE").param(code)
            .query((rs, row) -> {
                String difficulty = rs.getString("difficulty");
                return new Match(rs.getObject("challenge_id", UUID.class), rs.getString("code"),
                    instant(rs.getObject("invite_expires_at", OffsetDateTime.class)),
                    instant(rs.getObject("starts_at", OffsetDateTime.class)),
                    instant(rs.getObject("ends_at", OffsetDateTime.class)),
                    difficulty == null ? null : Difficulty.valueOf(difficulty), rs.getInt("duration_minutes"),
                    rs.getInt("puzzle_count"), rs.getBoolean("points_scoring"));
            }).optional();
    }

    List<Player> players(UUID id) {
        return jdbc.sql("""
            SELECT slot, token_hash, ready_at IS NOT NULL, google_subject, username
            FROM challenge_players LEFT JOIN players USING (player_id)
            WHERE challenge_id = ? ORDER BY slot
            """).param(id).query((rs, row) -> new Player(rs.getInt(1), rs.getString(2), rs.getBoolean(3), rs.getString(4), rs.getString(5))).list();
    }

    void addPlayer(UUID id, int slot, String hash, Instant now, UUID guestId, String historySubject) {
        jdbc.sql("""
            INSERT INTO challenge_players (challenge_id, slot, token_hash, joined_at, guest_id, history_google_subject)
            VALUES (?, ?, ?, ?, ?, ?)
            """).params(id, slot, hash, timestamp(now), guestId, historySubject).update();
    }

    void rememberBrowser(UUID id, int slot, UUID guestId) {
        if (guestId == null) return;
        jdbc.sql("UPDATE challenge_players SET guest_id = ? WHERE challenge_id = ? AND slot = ?")
            .params(guestId, id, slot).update();
    }

    void ready(UUID id, int slot, Instant now) {
        jdbc.sql("""
            UPDATE challenge_players SET ready_at = COALESCE(ready_at, ?) WHERE challenge_id = ? AND slot = ?
            """).params(timestamp(now), id, slot).update();
    }

    void addAccountPlayer(UUID id, int slot, UUID playerId, String reservedHash, Instant now) {
        jdbc.sql("""
            INSERT INTO challenge_players (challenge_id, slot, token_hash, joined_at, player_id)
            VALUES (?, ?, ?, ?, ?)
            """).params(id, slot, reservedHash, timestamp(now), playerId).update();
    }

    Optional<Instant> earliestResumeDeadline(UUID id) {
        return jdbc.sql("SELECT resume_until FROM challenge_players WHERE challenge_id = ? AND resume_until IS NOT NULL ORDER BY resume_until LIMIT 1")
            .param(id).query((rs, row) -> instant(rs.getObject(1, OffsetDateTime.class))).optional();
    }

    Instant markAway(UUID id, int slot, Instant until) {
        return jdbc.sql("""
            UPDATE challenge_players SET resume_until = COALESCE(resume_until, ?)
            WHERE challenge_id = ? AND slot = ? RETURNING resume_until
            """).params(timestamp(until), id, slot)
            .query((rs, row) -> instant(rs.getObject(1, OffsetDateTime.class))).single();
    }

    void clearAway(UUID id, int slot) {
        jdbc.sql("UPDATE challenge_players SET resume_until = NULL WHERE challenge_id = ? AND slot = ?")
            .params(id, slot).update();
    }

    void schedule(UUID id, Instant start, Instant end) {
        jdbc.sql("UPDATE challenges SET starts_at = ?, ends_at = ? WHERE challenge_id = ?")
            .params(timestamp(start), timestamp(end), id).update();
    }

    void finish(UUID id, Instant now) {
        jdbc.sql("UPDATE challenges SET ends_at = ? WHERE challenge_id = ?")
            .params(timestamp(now), id).update();
    }

    List<Pinned> pack(UUID id) {
        return jdbc.sql("""
            SELECT position, puzzle_id AS "puzzleId", version FROM challenge_puzzles WHERE challenge_id = ? ORDER BY position
            """).param(id).query(Pinned.class).list();
    }

    int solved(UUID id, int slot) {
        return jdbc.sql("""
            SELECT count(*) FROM challenge_attempts WHERE challenge_id = ? AND slot = ? AND verdict = 'CORRECT'
            """).params(id, slot).query(Integer.class).single();
    }

    List<ScoringCounts> scoringCounts(UUID id) {
        return jdbc.sql("""
            SELECT a.slot, v.public_content->>'difficulty' AS difficulty,
                   count(*) FILTER (WHERE a.verdict = 'CORRECT') AS solved,
                   count(*) FILTER (WHERE a.verdict = 'CORRECT' AND NOT EXISTS (
                       SELECT 1 FROM challenge_attempts b
                       WHERE b.challenge_id = a.challenge_id AND b.position = a.position
                         AND b.slot <> a.slot AND b.verdict = 'CORRECT' AND b.submitted_at <= a.submitted_at
                   )) AS "firstSolves",
                   count(*) FILTER (WHERE a.verdict <> 'CORRECT') AS missed
            FROM challenge_attempts a
            JOIN challenge_puzzles p ON p.challenge_id = a.challenge_id AND p.position = a.position
            JOIN puzzle_versions v ON v.puzzle_id = p.puzzle_id AND v.version = p.version
            WHERE a.challenge_id = ?
            GROUP BY a.slot, v.public_content->>'difficulty'
            """).param(id).query(ScoringCounts.class).list();
    }

    Optional<SavedAttempt> attempt(UUID id, int slot, UUID attempt) {
        return jdbc.sql("""
            SELECT position, answer, verdict FROM challenge_attempts
            WHERE challenge_id = ? AND slot = ? AND attempt_id = ?
            """).params(id, slot, attempt).query((rs, row) -> new SavedAttempt(rs.getInt(1),
                json.readValue(rs.getString(2), Answer.class), Verdict.valueOf(rs.getString(3)))).optional();
    }

    void save(UUID id, int slot, int position, UUID attemptId, Answer answer, Verdict verdict, Instant now) {
        jdbc.sql("INSERT INTO challenge_attempts VALUES (?, ?, ?, ?, ?::jsonb, ?, ?)")
            .params(id, slot, position, attemptId, json.writeValueAsString(answer), verdict.name(), timestamp(now)).update();
    }

    private static OffsetDateTime timestamp(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }

    private static Instant instant(OffsetDateTime timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}
