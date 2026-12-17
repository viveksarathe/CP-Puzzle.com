package com.cppuzzles;

import static com.cppuzzles.PuzzleModels.*;
import static org.springframework.http.HttpStatus.*;

import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class PuzzleService {
    private final PuzzleRepository repository;
    private final PuzzleGrader grader;

    PuzzleService(PuzzleRepository repository, PuzzleGrader grader) {
        this.repository = repository;
        this.grader = grader;
    }

    List<Summary> list(String topic, Type type) {
        return repository.list().stream()
            .filter(puzzle -> topic == null || puzzle.topic().equalsIgnoreCase(topic))
            .filter(puzzle -> type == null || puzzle.type() == type).toList();
    }

    Definition load(String id, Integer version) {
        if (version != null && version < 1) throw new ResponseStatusException(BAD_REQUEST, "Invalid puzzle version.");
        return repository.find(id, version)
            .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Puzzle version not found."));
    }

    Feedback grade(String id, Answer answer) {
        if (answer.version() == null || answer.version() < 1) {
            throw new ResponseStatusException(BAD_REQUEST, "Provide a puzzle version.");
        }
        load(id, null);
        var definition = repository.find(id, answer.version()).orElseThrow(
            () -> new ResponseStatusException(CONFLICT, "This draft version is unavailable. Start a new round."));
        return grader.grade(definition, answer);
    }

    Feedback recordPracticeAttempt(String id, Answer answer, UUID guestId, String subject) {
        Feedback feedback = grade(id, answer);
        if (feedback.verdict() == Verdict.CORRECT && (guestId != null || subject != null)) {
            repository.savePracticeSolve(id, guestId, subject);
        }
        return feedback;
    }

    void report(String id, UUID guest, Answer answer) {
        if (guest == null || grade(id, answer).verdict() != Verdict.UNREVIEWED) {
            throw new ResponseStatusException(BAD_REQUEST, "Provide a guest ID and an unreviewed plan.");
        }
        repository.report(guest, id, answer);
    }

    void vote(String id, int version, UUID guest, Vote value) {
        if (guest == null || value == null) throw new ResponseStatusException(BAD_REQUEST, "Provide a guest and vote.");
        load(id, version);
        repository.vote(guest, id, version, value);
    }
}
