package com.cppuzzles;

import static com.cppuzzles.PuzzleModels.*;

import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.sql.init.dependency.DependsOnDatabaseInitialization;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

@Repository
@DependsOnDatabaseInitialization
public class PuzzleRepository {
    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final PlatformTransactionManager transactions;
    private List<String> playableIds;

    PuzzleRepository(JdbcClient jdbc, ObjectMapper json, PlatformTransactionManager transactions) {
        this.jdbc = jdbc;
        this.json = json;
        this.transactions = transactions;
    }

    @PostConstruct
    void seed() throws IOException {
        var original = readCatalog("puzzles.json");
        var playable = readCatalog("playable-puzzles.json");
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            original.forEach(this::insertVersion);
            playable.forEach(this::insertVersion);
        });
        playableIds = playable.stream().map(entry -> entry.puzzle().id()).distinct().toList();
    }

    private List<Seed> readCatalog(String name) throws IOException {
        try (var catalog = new ClassPathResource(name).getInputStream()) {
            return Arrays.asList(json.readValue(catalog, Seed[].class));
        }
    }

    private void insertVersion(Seed entry) {
        Puzzle puzzle = entry.puzzle();
        jdbc.sql("INSERT INTO puzzles VALUES (?) ON CONFLICT DO NOTHING")
            .param(puzzle.id()).update();
        jdbc.sql("INSERT INTO puzzle_versions VALUES (?, ?, ?::jsonb, ?::jsonb) ON CONFLICT DO NOTHING")
            .params(puzzle.id(), puzzle.version(), json.writeValueAsString(puzzle),
                json.writeValueAsString(entry.grading())).update();
    }

    List<Summary> list() {
        return jdbc.sql("""
            SELECT DISTINCT ON (puzzle_id) puzzle_id AS id, version, public_content->>'title' AS title,
                   public_content->>'topic' AS topic, public_content->>'difficulty' AS difficulty,
                   public_content->>'type' AS type
            FROM puzzle_versions WHERE puzzle_id IN (:ids) ORDER BY puzzle_id, version DESC
            """).param("ids", playableIds).query(Summary.class).list();
    }

    java.util.Optional<Definition> find(String id, Integer version) {
        var query = version == null
            ? "SELECT public_content, grading_data FROM puzzle_versions WHERE puzzle_id = ? ORDER BY version DESC LIMIT 1"
            : "SELECT public_content, grading_data FROM puzzle_versions WHERE puzzle_id = ? AND version = ?";
        var statement = jdbc.sql(query).param(id);
        if (version != null) statement.param(version);
        return statement.query((rs, row) -> new Definition(
            json.readValue(rs.getString(1), Puzzle.class),
            json.readValue(rs.getString(2), Grading.class))).optional();
    }

    void savePracticeSolve(String id, UUID guestId, String subject) {
        jdbc.sql("""
            INSERT INTO practice_solves (player_key, puzzle_id)
            SELECT player_key, ? FROM (VALUES (CAST(? AS text)), (CAST(? AS text))) AS keys(player_key)
            WHERE player_key IS NOT NULL
            ON CONFLICT DO NOTHING
            """).params(id, guestId == null ? null : "guest:" + guestId, subject == null ? null : "account:" + subject)
            .update();
    }

    void vote(UUID guest, String id, int version, Vote vote) {
        jdbc.sql("""
            INSERT INTO puzzle_votes VALUES (?, ?, ?, ?)
            ON CONFLICT (guest_id, puzzle_id, version) DO UPDATE SET value = EXCLUDED.value
            """).params(guest, id, version, vote.name()).update();
    }

    void report(UUID guest, String id, Answer answer) {
        jdbc.sql("""
            INSERT INTO puzzle_reports (guest_id, puzzle_id, version, answer)
            VALUES (?, ?, ?, ?::jsonb) ON CONFLICT DO NOTHING
            """).params(guest, id, answer.version(), json.writeValueAsString(answer)).update();
    }
}
