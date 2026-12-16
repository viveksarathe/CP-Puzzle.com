package com.cppuzzles;

import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/puzzles/{id}/versions/{version}/vote")
public class VoteController {
    private final PuzzleService puzzles;

    public record Request(UUID guestId, PuzzleModels.Vote value) {}

    VoteController(PuzzleService puzzles) {
        this.puzzles = puzzles;
    }

    @PutMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void vote(@PathVariable String id, @PathVariable int version, @RequestBody Request request) {
        puzzles.vote(id, version, request.guestId(), request.value());
    }
}
