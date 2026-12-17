package com.cppuzzles;

import static com.cppuzzles.ChallengeService.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/me/challenges")
class AccountChallengeController {
    private final ChallengeService challenges;

    AccountChallengeController(ChallengeService challenges) {
        this.challenges = challenges;
    }

    @GetMapping("/{code}")
    State get(@PathVariable String code, @AuthenticationPrincipal Jwt user) {
        return challenges.get(code, Participant.account(user.getSubject()));
    }

    @PostMapping("/{code}/ready")
    State ready(@PathVariable String code, @AuthenticationPrincipal Jwt user) {
        return challenges.ready(code, Participant.account(user.getSubject()));
    }

    @PostMapping("/{code}/exit")
    Exit exit(@PathVariable String code, @AuthenticationPrincipal Jwt user) {
        return challenges.exit(code, Participant.account(user.getSubject()));
    }

    @PostMapping("/{code}/resume")
    State resume(@PathVariable String code, @AuthenticationPrincipal Jwt user) {
        return challenges.resume(code, Participant.account(user.getSubject()));
    }

    @PutMapping("/{code}/attempts/{position}")
    AttemptResult attempt(@PathVariable String code, @PathVariable int position, @AuthenticationPrincipal Jwt user,
                          @RequestBody PuzzleModels.Attempt attempt) {
        return challenges.attempt(code, Participant.account(user.getSubject()), position, attempt);
    }
}
