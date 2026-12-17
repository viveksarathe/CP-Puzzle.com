package com.cppuzzles;

import static com.cppuzzles.ChallengeService.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/challenges")
public class ChallengeController {
    public record JoinRequest(String joinToken) {}
    public record CreateRequest(Difficulty difficulty, Integer durationMinutes, Integer puzzleCount) {}

    private final ChallengeService challenges;

    ChallengeController(ChallengeService challenges) {
        this.challenges = challenges;
    }

    @PostMapping
    Entry create(@RequestBody(required = false) CreateRequest request) {
        return request == null ? challenges.create(null, null, null, null, null)
            : challenges.create(request.difficulty(), request.durationMinutes(), request.puzzleCount(), null, null);
    }

    @GetMapping("/{code}/preview")
    Preview preview(@PathVariable String code) { return challenges.preview(code); }

    @PostMapping("/{code}/join")
    Entry join(@PathVariable String code, @RequestHeader(name = "Authorization", required = false) String auth,
               @RequestBody(required = false) JoinRequest request) {
        return challenges.join(code, token(auth), request == null ? null : request.joinToken(), null, null);
    }

    @PostMapping("/{code}/ready")
    State ready(@PathVariable String code, @RequestHeader(name = "Authorization", required = false) String auth) {
        return challenges.ready(code, Participant.guest(token(auth)), null);
    }

    @GetMapping("/{code}")
    State get(@PathVariable String code, @RequestHeader(name = "Authorization", required = false) String auth) {
        return challenges.get(code, Participant.guest(token(auth)));
    }

    @PostMapping("/{code}/exit")
    Exit exit(@PathVariable String code, @RequestHeader(name = "Authorization", required = false) String auth) {
        return challenges.exit(code, Participant.guest(token(auth)));
    }

    @PostMapping("/{code}/resume")
    State resume(@PathVariable String code, @RequestHeader(name = "Authorization", required = false) String auth) {
        return challenges.resume(code, Participant.guest(token(auth)));
    }

    @PutMapping("/{code}/attempts/{position}")
    AttemptResult attempt(@PathVariable String code, @PathVariable int position, @RequestBody PuzzleModels.Attempt attempt,
                          @RequestHeader(name = "Authorization", required = false) String auth) {
        return challenges.attempt(code, Participant.guest(token(auth)), position, attempt);
    }

    private String token(String header) {
        return header != null && header.startsWith("Bearer ") ? header.substring(7) : null;
    }
}
