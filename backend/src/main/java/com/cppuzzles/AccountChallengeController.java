package com.cppuzzles;

import static com.cppuzzles.ChallengeService.*;
import java.security.Principal;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/me/challenges")
class AccountChallengeController {
    record ReadyRequest(UUID guestId) {}
    private final ChallengeService challenges;

    AccountChallengeController(ChallengeService challenges) {
        this.challenges = challenges;
    }

    @GetMapping("/{code}")
    State get(@PathVariable String code, Principal user) {
        return challenges.get(code, Participant.account(user.getName()));
    }

    @PostMapping("/{code}/ready")
    State ready(@PathVariable String code, Principal user, @RequestBody(required = false) ReadyRequest request) {
        return challenges.ready(code, Participant.account(user.getName()), request == null ? null : request.guestId());
    }

    @PostMapping("/{code}/exit")
    Exit exit(@PathVariable String code, Principal user) {
        return challenges.exit(code, Participant.account(user.getName()));
    }

    @PostMapping("/{code}/resume")
    State resume(@PathVariable String code, Principal user) {
        return challenges.resume(code, Participant.account(user.getName()));
    }

    @PutMapping("/{code}/attempts/{position}")
    AttemptResult attempt(@PathVariable String code, @PathVariable int position, Principal user,
                          @RequestBody PuzzleModels.Attempt attempt) {
        return challenges.attempt(code, Participant.account(user.getName()), position, attempt);
    }
}
