---
name: cp-puzzles-author
description: Draft, review, or implement original problems for CP Puzzles, including Build the Solution, Repair the Solution, and Prove or Break. Use for detailed statements, small examples, meaningful C++ block names, difficulty calibration, and reviewed grading cases.
---

# Author CP Puzzles problems

Design one algorithmic decision per puzzle for a short mobile session. Use a small, self-contained problem. Give the player the rules and any algorithmic mechanics needed to reason through it. Calibrate difficulty by how much the player needs to track, with less complexity than a competitive programming contest problem.

## Difficulty

| Level | Expected effort | Typical decision |
| --- | --- | --- |
| Easy | Solve mentally with little deliberation. The examples are readable at a glance. | Recognize a familiar operation or distinguish a boundary case such as below zero versus at most zero. |
| Medium | Think through competing approaches and mentally trace a tiny input. Aim for play without paper. | Compare two or three plausible strategies, such as ordering meetings by start time, end time, or duration. |
| Hard | Follow a few state changes. A short pen-and-paper trace or tiny table can help. Keep the task approachable and traceable in one pass. | Decide when to move the left edge of a supplied sliding window while tracing a five-item example. |

Increase difficulty through the reasoning needed for the choice. Keep arithmetic, wording, and input sizes simple. Avoid combining unrelated techniques in one puzzle.

## Draft for review

When the user asks for a draft or wants to approve wording first, reply with the problem as text. Include C++ snippets when requested. Update the app or catalog only after approval or an explicit request to implement.

1. Give the title, topic, difficulty, and puzzle format. Explain the goal, inputs and their meaning, expected result, and any boundary rules that affect the answer. Use plain language and enough detail for the player to reconstruct the rules from the statement. Keep the accepted strategy out of the player-facing statement.
2. Include at least three examples. For each, show the exact input, expected result, and a short explanation. Cover a representative case, a meaningful edge case, and a case that exposes a plausible misconception. Keep them small enough for the chosen difficulty level.
3. Describe each function by what it actually does. Give it a meaningful, distinct verb-led name, such as `sortMeetingsByEndTime`, `selectNonOverlappingMeetingsInOrder`, or `countIntervals`. For each block, specify what it receives, what it returns, and relevant assumptions such as order, indexing, or endpoint behavior. Make wrong choices plausible using real operations.
4. Follow the format's interaction. Build starts with an empty board and uses an ordered sequence of blocks. Repair provides a prefilled failing plan and a small case that shows the failure. Prove or Break provides a precise claim, verdict choices, and separate evidence choices.
5. Keep the answer key separate from the player-facing draft. When supplying the key, include the accepted sequence or verdict–evidence pair, why it works, and a checked counterexample for each wrong plan designated as known wrong. Use a concise complexity explanation when the output is correct but violates an explicit performance target.

## Review and implement

- Confirm that the difficulty matches the mental work required by the examples and distractors. Read the statement before opening the answer key and check that its rules determine every sample output.
- Compile the C++ blocks with their required includes and shared types. Run the displayed examples and reviewed wrong plans. Check that the expected output, actual output, and explanation agree with the code. Handle other well-formed sequences as unreviewed unless they have been checked.
- For implementation in this repo, consult `Context/CP-Puzzles-V1-Build-Guide.md` and the current public puzzle and server grading models. Make sure every example appears in the normal puzzle UI. Update the public payload and rendering if they need to represent multiple examples while preserving existing stored versions and drafts.
- Store accepted answers, solution explanations, and grading counterexamples in server-side grading data. When revising a published puzzle, add a new version. Preserve older versions used by saved drafts and pinned friend matches.
