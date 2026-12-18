package com.cppuzzles;

import static com.cppuzzles.PuzzleModels.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/puzzles")
public class PuzzleController {
    private final PuzzleService puzzles;
    private final DailyPuzzles daily;

    PuzzleController(PuzzleService puzzles, DailyPuzzles daily) {
        this.puzzles = puzzles;
        this.daily = daily;
    }

    @GetMapping
    List<Summary> list(@RequestParam(required = false) String topic, @RequestParam(required = false) Type type) {
        return puzzles.list(topic, type);
    }

    @GetMapping("/daily")
    DailyPuzzles.Edition daily(@RequestParam(required = false) String date) {
        return daily.edition(date, Instant.now());
    }

    @GetMapping("/{id}")
    Puzzle get(@PathVariable String id, @RequestParam(required = false) Integer version) {
        return puzzles.load(id, version).puzzle();
    }

    @PostMapping("/{id}/attempts")
    Feedback grade(@PathVariable String id, @RequestBody Answer answer) {
        return puzzles.grade(id, answer);
    }

    record Report(UUID guestId, Integer version, List<String> blockIds) {}

    @PostMapping("/{id}/reports")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void report(@PathVariable String id, @RequestBody Report request) {
        puzzles.report(id, request.guestId(), new Answer(request.version(), request.blockIds(), null, null));
    }

    @GetMapping("/{id}/solution")
    Solution solution(@PathVariable String id, @RequestParam int version) {
        return puzzles.load(id, version).solution();
    }
}
