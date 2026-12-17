package com.cppuzzles;

import static com.cppuzzles.ChallengeService.*;
import static com.cppuzzles.PuzzleModels.*;

import java.security.Principal;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

/** Uses the website's session when present and the browser ID for guest history. */
@RestController
@RequestMapping("/api/me/play")
class PlayHistoryController {
    record CreateMatch(Difficulty difficulty, Integer durationMinutes, Integer puzzleCount, UUID guestId) {}
    record JoinMatch(String joinToken, UUID guestId) {}
    record PracticeAttempt(Integer version, List<String> blockIds, String verdict, String evidenceId, UUID guestId) {}

    private final ChallengeService challenges;
    private final PuzzleService puzzles;

    PlayHistoryController(ChallengeService challenges, PuzzleService puzzles) {
        this.challenges = challenges;
        this.puzzles = puzzles;
    }

    @PostMapping("/challenges")
    Entry create(@RequestBody CreateMatch request, Principal account) {
        return challenges.create(request.difficulty(), request.durationMinutes(), request.puzzleCount(), request.guestId(), subject(account));
    }

    @PostMapping("/challenges/{code}/join")
    Entry join(@PathVariable String code, @RequestBody JoinMatch request, Principal account) {
        return challenges.join(code, null, request.joinToken(), request.guestId(), subject(account));
    }

    @PostMapping("/puzzles/{id}/attempts")
    Feedback practice(@PathVariable String id, @RequestBody PracticeAttempt request, Principal account) {
        var answer = new Answer(request.version(), request.blockIds(), request.verdict(), request.evidenceId());
        return puzzles.recordPracticeAttempt(id, answer, request.guestId(), subject(account));
    }

    private String subject(Principal account) {
        return account == null ? null : account.getName();
    }
}
