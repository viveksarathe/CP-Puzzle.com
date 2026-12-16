package com.cppuzzles;

import static com.cppuzzles.PuzzleModels.*;
import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.util.HashSet;
import java.util.Objects;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
public class PuzzleGrader {
    Feedback grade(Definition definition, Answer answer) {
        Puzzle puzzle = definition.puzzle();
        Grading grading = definition.grading();
        if (puzzle.type() == Type.PROVE_OR_BREAK) {
            if (answer.blockIds() != null
                || puzzle.verdicts().stream().noneMatch(choice -> choice.id().equals(answer.verdict()))
                || puzzle.evidence().stream().noneMatch(choice -> choice.id().equals(answer.evidenceId()))) {
                throw new ResponseStatusException(BAD_REQUEST, "Choose a valid verdict and supporting evidence.");
            }
            Pair pair = new Pair(answer.verdict(), answer.evidenceId());
            if (grading.acceptedPairs().contains(pair)) return correct(grading);
            boolean verdictMatches = grading.acceptedPairs().stream()
                .anyMatch(accepted -> accepted.verdict().equals(pair.verdict()));
            return new Feedback(Verdict.KNOWN_WRONG, verdictMatches
                ? "The verdict is right. Choose evidence that supports it."
                : "Reconsider the verdict and the evidence it needs.", null, null, null);
        }

        var plan = answer.blockIds();
        if (answer.verdict() != null || answer.evidenceId() != null || plan == null || plan.isEmpty()
            || new HashSet<>(plan).size() != plan.size() || plan.stream().anyMatch(Objects::isNull)
            || !puzzle.blocks().stream().map(Block::id).toList().containsAll(plan)) {
            throw new ResponseStatusException(BAD_REQUEST, "Submit a nonempty plan with distinct blocks from this puzzle.");
        }
        if (grading.acceptedPlans().contains(plan)) return correct(grading);
        for (Wrong wrong : grading.wrong()) {
            if (wrong.plan().equals(plan)) {
                return new Feedback(Verdict.KNOWN_WRONG, wrong.message(), wrong.input(), wrong.actual(), wrong.expected());
            }
        }
        return new Feedback(Verdict.UNREVIEWED, "This sequence is not a reviewed solution.", null, null, null);
    }

    private Feedback correct(Grading grading) {
        return new Feedback(Verdict.CORRECT, grading.explanation(), null, null, null);
    }
}
