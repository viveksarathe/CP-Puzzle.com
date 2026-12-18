package com.cppuzzles;

import com.cppuzzles.PuzzleModels.Summary;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.NOT_FOUND;

@Service
class DailyPuzzles {
    private static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");
    private static final LocalDate FIRST_DATE = LocalDate.of(2026, 12, 19);
    private static final int EDITION_VERSION = 1;

    // Keep this order and version fixed so a published date always opens the same puzzle.
    private static final List<String> ROTATION = List.of(
        "freezing-readings",
        "robot-distance",
        "first-passing-score",
        "last-bus",
        "reversing-the-scores",
        "even-number-total",
        "rising-steps",
        "cap-sensor-readings",
        "odd-positions",
        "distinct-lockers",
        "lonely-labels",
        "zero-sum-pair-labels",
        "third-place-score",
        "smallest-distinct-gap",
        "first-at-least-seven",
        "count-sorted-fives",
        "count-ascii-digits",
        "remove-spaces-only",
        "casefold-signal",
        "compress-key-runs",
        "bit-zero-tags",
        "set-bit-total",
        "common-packet-divisor",
        "included-ledger-prefix",
        "erase-with-backspace",
        "average-even-claim",
        "xor-identical-pairs",
        "same-sum-lists",
        "last-index-claim",
        "sorting-keeps-sum",
        "queue-front-claim",
        "stack-peek-claim",
        "alphabet-length-claim",
        "neighbor-symmetry",
        "prefix-zero-claim"
    );

    record Edition(String date, String currentDate, String serverTime, String nextRollover, Summary puzzle) {}

    private final PuzzleService puzzles;

    DailyPuzzles(PuzzleService puzzles) {
        this.puzzles = puzzles;
    }

    Edition edition(String requested, Instant now) {
        var today = now.atZone(ZONE).toLocalDate();
        var date = requested == null ? today : parseDate(requested);
        if (date.isBefore(FIRST_DATE) || date.isAfter(today)) {
            throw new ResponseStatusException(NOT_FOUND, "There is no Daily Puzzle for that date.");
        }
        var offset = ChronoUnit.DAYS.between(FIRST_DATE, date);
        var id = ROTATION.get((int) (offset % ROTATION.size()));
        var puzzle = puzzles.load(id, EDITION_VERSION).puzzle();
        var summary = new Summary(puzzle.id(), puzzle.version(), puzzle.title(),
            puzzle.topic(), puzzle.difficulty(), puzzle.type());
        var rollover = today.plusDays(1).atStartOfDay(ZONE).toInstant();
        return new Edition(date.toString(), today.toString(), now.toString(), rollover.toString(), summary);
    }

    private static LocalDate parseDate(String requested) {
        try {
            if (requested.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) return LocalDate.parse(requested);
        } catch (DateTimeParseException ignored) {
            // Return the same response for malformed dates and invalid calendar dates.
        }
        throw new ResponseStatusException(BAD_REQUEST, "Choose a Daily Puzzle date in YYYY-MM-DD format.");
    }
}
