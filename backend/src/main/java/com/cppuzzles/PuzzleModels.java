package com.cppuzzles;

import java.util.List;

public final class PuzzleModels {
    private PuzzleModels() {}

    public enum Type { BUILD, REPAIR, PROVE_OR_BREAK }
    public enum Verdict { CORRECT, KNOWN_WRONG, UNREVIEWED }
    public enum Vote { UP, DOWN }

    public record Block(String id, String name, String description, String input,
                        String output, String note, String code) {}
    public record Choice(String id, String text) {}
    public record Example(String input, String output, String explanation) {}
    public record Summary(String id, int version, String title, String topic,
                          String difficulty, Type type) {}
    public record Puzzle(String id, int version, String title, String topic, String difficulty,
                         Type type, String statement, String constraints, String input, String output,
                         List<Block> blocks, List<String> initialPlan, String claim,
                         List<Choice> verdicts, List<Choice> evidence, Feedback startingFeedback,
                         List<Example> examples) {}
    public record Answer(Integer version, List<String> blockIds, String verdict, String evidenceId) {}
    public record Attempt(java.util.UUID attemptId, Integer version, List<String> blockIds,
                          String verdict, String evidenceId) {
        Answer answer() { return new Answer(version, blockIds, verdict, evidenceId); }
    }
    public record Feedback(Verdict verdict, String message, String input, String actual, String expected) {}
    public record Wrong(List<String> plan, String message, String input, String actual, String expected) {}
    public record Pair(String verdict, String evidenceId) {}
    public record Grading(List<List<String>> acceptedPlans, List<Pair> acceptedPairs,
                          List<Wrong> wrong, String explanation) {}
    public record Solution(String explanation, List<String> blockIds, Pair pair) {}
    public record Definition(Puzzle puzzle, Grading grading) {
        Solution solution() {
            return new Solution(grading.explanation(), grading.acceptedPlans().stream().findFirst().orElse(null),
                grading.acceptedPairs().stream().findFirst().orElse(null));
        }
    }
    public record Seed(Puzzle puzzle, Grading grading) {}
}
