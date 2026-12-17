package com.cppuzzles;

import static com.cppuzzles.ChallengeRepository.*;
import static com.cppuzzles.PuzzleModels.*;
import static org.springframework.http.HttpStatus.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ChallengeService {
    public enum Phase { LOBBY, COUNTDOWN, PLAYING, FINISHED, CANCELLED }
    public enum Outcome { WIN, LOSS, DRAW }
    public enum Difficulty { EASY, MEDIUM, HARD, MIXED }
    public record Review(String id, int version, String title, Solution solution) {}
    public record Scorecard(int solved, int solvePoints, int firstSolves, int missed, int points) {}
    public record ScoringRules(int easyPoints, int mediumPoints, int hardPoints, int firstSolveBonus, int missPenalty) {
        Scorecard score(List<ScoringCounts> counts, int slot) {
            int solved = 0;
            int solvePoints = 0;
            int firstSolves = 0;
            int missed = 0;
            for (ScoringCounts difficulty : counts) {
                if (difficulty.slot() != slot) continue;
                int pointsPerSolve = switch (difficulty.difficulty()) {
                    case "Easy" -> easyPoints;
                    case "Medium" -> mediumPoints;
                    case "Hard" -> hardPoints;
                    default -> throw new IllegalStateException("Unexpected puzzle difficulty: " + difficulty.difficulty());
                };
                solved += difficulty.solved();
                solvePoints += difficulty.solved() * pointsPerSolve;
                firstSolves += difficulty.firstSolves();
                missed += difficulty.missed();
            }
            int points = solvePoints + firstSolves * firstSolveBonus - missed * missPenalty;
            return new Scorecard(solved, solvePoints, firstSolves, missed, points);
        }
    }
    public record Results(int yourScore, int friendScore, Outcome outcome, List<Review> reviews,
                          Scorecard yourBreakdown, Scorecard friendBreakdown) {}
    public record Standing(int score, int solved) {}
    public record LiveScore(Standing you, Standing opponent) {}
    public record State(String code, Phase phase, Instant serverTime, Instant startsAt, Instant endsAt,
                        Difficulty difficulty, int durationMinutes, int puzzleCount, boolean ready, boolean friendJoined, boolean friendReady,
                        Integer position, Integer packSize, Puzzle puzzle, Results results, String opponentUsername,
                        ScoringRules scoringRules, LiveScore liveScore) {}
    public record Entry(String inviteUrl, String participantToken, State state) {}
    public record AttemptResult(Verdict verdict) {}
    public record Exit(Instant resumeUntil, Instant serverTime) {}
    public record Preview(Difficulty difficulty, int durationMinutes, int puzzleCount) {}
    public record Participant(String token, String subject) {
        static Participant guest(String token) { return new Participant(token, null); }
        static Participant account(String subject) { return new Participant(null, Objects.requireNonNull(subject)); }
    }

    private final ChallengeRepository repository;
    private final PuzzleService puzzles;
    private final PuzzleGrader grader;
    private final Clock clock;
    private final String webOrigin;
    private final SecureRandom random = new SecureRandom();
    private static final ScoringRules POINTS = new ScoringRules(100, 150, 200, 25, 30);

    ChallengeService(ChallengeRepository repository, PuzzleService puzzles, PuzzleGrader grader,
                     Clock clock, @Value("${app.web-origin}") String webOrigin) {
        this.repository = repository;
        this.puzzles = puzzles;
        this.grader = grader;
        this.clock = clock;
        this.webOrigin = webOrigin;
    }

    @Transactional
    public Entry create(Difficulty difficulty, Integer durationMinutes, Integer puzzleCount, UUID guestId, String historySubject) {
        Difficulty selectedDifficulty = difficulty == null ? Difficulty.MIXED : difficulty;
        int minutes = durationMinutes == null ? 3 : durationMinutes;
        if (minutes != 3 && minutes != 5 && minutes != 10) {
            throw new ResponseStatusException(BAD_REQUEST, "Choose a duration of 3, 5, or 10 minutes.");
        }
        Instant now = now();
        Match match = new Match(UUID.randomUUID(), randomToken(12), now.plus(7, ChronoUnit.DAYS), null, null,
            selectedDifficulty, minutes, validatePuzzleCount(puzzleCount), true);
        repository.create(match, now);
        String token = randomToken(32);
        repository.addPlayer(match.id(), 1, hash(token), now, guestId, historySubject);
        return entry(match, repository.players(match.id()).getFirst(), token, now);
    }

    @Transactional
    public Match createPrivate(UUID sender, UUID recipient, Difficulty difficulty, int minutes, int puzzleCount) {
        Instant now = now();
        Match match = new Match(UUID.randomUUID(), randomToken(12), now.plus(7, ChronoUnit.DAYS), null, null,
            difficulty, minutes, validatePuzzleCount(puzzleCount), true);
        repository.create(match, now);
        repository.addAccountPlayer(match.id(), 1, sender, hash(randomToken(32)), now);
        repository.addAccountPlayer(match.id(), 2, recipient, hash(randomToken(32)), now);
        return match;
    }

    @Transactional
    public Preview preview(String code) {
        Match match = lock(code);
        if (repository.players(match.id()).stream().anyMatch(player -> player.subject() != null)) {
            throw new ResponseStatusException(NOT_FOUND, "Invite not found.");
        }
        ensureActiveInvite(match, now());
        return new Preview(match.difficulty(), match.durationMinutes(), match.puzzleCount());
    }

    static int validatePuzzleCount(Integer puzzleCount) {
        int count = puzzleCount == null ? 5 : puzzleCount;
        if (count < 1 || count > 10) throw new ResponseStatusException(BAD_REQUEST, "Choose between 1 and 10 puzzles.");
        return count;
    }

    private List<Difficulty> difficultyOrder(Difficulty difficulty, int count) {
        if (difficulty != null && difficulty != Difficulty.MIXED) return Collections.nCopies(count, difficulty);
        var cycle = List.of(Difficulty.EASY, Difficulty.MEDIUM, Difficulty.MEDIUM, Difficulty.HARD, Difficulty.EASY);
        var order = new ArrayList<Difficulty>(count);
        for (int i = 0; i < count / cycle.size(); i++) order.addAll(cycle);
        int remaining = count % cycle.size();
        if (remaining == 3) order.addAll(List.of(Difficulty.EASY, Difficulty.MEDIUM, Difficulty.HARD));
        else order.addAll(cycle.subList(0, remaining));
        return order;
    }

    private List<Summary> makePack(Difficulty difficulty, int count, Set<String> excluded) {
        List<Difficulty> order = difficultyOrder(difficulty, count);
        List<Summary> available = new ArrayList<>(puzzles.list(null, null));
        available.removeIf(puzzle -> excluded.contains(puzzle.id()));
        Collections.shuffle(available, random);
        List<Summary> pack = new ArrayList<>(order.size());
        for (Difficulty level : order) {
            Summary next = available.stream().filter(puzzle -> level.name().equalsIgnoreCase(puzzle.difficulty()))
                .findFirst().orElseThrow(() -> new ResponseStatusException(CONFLICT,
                    "Not enough unseen " + level.name().toLowerCase(Locale.ROOT)
                    + " puzzles for this match. Try fewer puzzles or another difficulty."));
            pack.add(next);
            available.remove(next);
        }
        return pack;
    }

    @Transactional
    public Entry join(String code, String token, String joinToken, UUID guestId, String historySubject) {
        Match match = lock(code);
        Instant now = now();
        List<Player> players = repository.players(match.id());
        if (players.stream().anyMatch(player -> player.subject() != null)) {
            throw new ResponseStatusException(NOT_FOUND, "Invite not found.");
        }
        if (token != null) return entry(match, authenticate(players, Participant.guest(token)), token, now);
        ensureActiveInvite(match, now);
        if (joinToken == null || !joinToken.matches("[A-Za-z0-9_-]{43}")) {
            throw new ResponseStatusException(BAD_REQUEST, "Provide a valid join token.");
        }
        String tokenHash = hash(joinToken);
        if (players.size() == 2) {
            Player friend = players.get(1);
            if (matches(friend, tokenHash)) return entry(match, friend, joinToken, now);
            throw new ResponseStatusException(CONFLICT, "Both guest slots are taken.");
        }
        repository.addPlayer(match.id(), 2, tokenHash, now, guestId, historySubject);
        return entry(match, new Player(2, tokenHash, false, null, null), joinToken, now);
    }

    @Transactional
    public State get(String code, Participant participant) {
        Match match = lock(code);
        return state(match, authenticate(repository.players(match.id()), participant), now());
    }

    @Transactional
    public State ready(String code, Participant participant, UUID guestId) {
        Match match = lock(code);
        List<Player> players = repository.players(match.id());
        Player player = authenticate(players, participant);
        Instant now = now();
        ensureActiveInvite(match, now);
        if (match.start() == null) {
            repository.rememberBrowser(match.id(), player.slot(), guestId);
            repository.ready(match.id(), player.slot(), now);
            player = new Player(player.slot(), player.hash(), true, player.subject(), player.username());
            if (repository.players(match.id()).stream().filter(Player::ready).count() == 2) {
                repository.pinPack(match.id(), makePack(match.difficulty(), match.puzzleCount(), repository.previouslySolved(match.id())));
                now = now();
                Instant start = now.plusSeconds(5);
                Instant end = start.plus(match.durationMinutes(), ChronoUnit.MINUTES);
                repository.schedule(match.id(), start, end);
                match = new Match(match.id(), match.code(), match.expiry(), start, end,
                    match.difficulty(), match.durationMinutes(), match.puzzleCount(), match.pointsScoring());
            }
        }
        return state(match, player, now);
    }

    @Transactional
    public Exit exit(String code, Participant participant) {
        Match match = lock(code);
        Player player = authenticate(repository.players(match.id()), participant);
        Instant now = now();
        Phase phase = phase(match, now);
        if (phase == Phase.CANCELLED || phase == Phase.FINISHED) return new Exit(null, now);
        ensureActiveInvite(match, now);
        Instant resumeUntil = now.plusSeconds(180);
        if (phase == Phase.PLAYING && repository.solved(match.id(), player.slot()) == repository.pack(match.id()).size()) {
            return new Exit(resumeUntil, now);
        }
        return new Exit(repository.markAway(match.id(), player.slot(), resumeUntil), now);
    }

    @Transactional
    public State resume(String code, Participant participant) {
        Match match = lock(code);
        Player player = authenticate(repository.players(match.id()), participant);
        Instant now = now();
        if (phase(match, now) != Phase.CANCELLED && phase(match, now) != Phase.FINISHED) {
            repository.clearAway(match.id(), player.slot());
        }
        return state(match, player, now);
    }

    @Transactional
    public AttemptResult attempt(String code, Participant participant, int position, Attempt request) {
        Match match = lock(code);
        Player player = authenticate(repository.players(match.id()), participant);
        if (request.attemptId() == null || request.version() == null || request.version() < 1 || position < 1) {
            throw new ResponseStatusException(BAD_REQUEST, "Provide an attempt ID, position, and puzzle version.");
        }
        var previous = repository.attempt(match.id(), player.slot(), request.attemptId());
        if (previous.isPresent()) {
            var saved = previous.get();
            if (saved.position() != position || !saved.answer().equals(request.answer())) {
                throw new ResponseStatusException(CONFLICT, "That attempt ID already has a different submission.");
            }
            return new AttemptResult(saved.verdict());
        }

        Instant now = now();
        ensureActiveInvite(match, now);
        if (phase(match, now) != Phase.PLAYING) {
            throw new ResponseStatusException(CONFLICT, "The match is outside its playing time.");
        }
        List<Pinned> pack = repository.pack(match.id());
        if (position > pack.size() || position != repository.solved(match.id(), player.slot()) + 1
            || pack.get(position - 1).version() != request.version()) {
            throw new ResponseStatusException(CONFLICT, "Refresh to get the active puzzle.");
        }
        Pinned pinned = pack.get(position - 1);
        Verdict verdict = grader.grade(puzzles.load(pinned.puzzleId(), pinned.version()), request.answer()).verdict();
        repository.save(match.id(), player.slot(), position, request.attemptId(), request.answer(), verdict, now);
        if (verdict == Verdict.CORRECT && position == pack.size()) {
            repository.clearAway(match.id(), player.slot());
            if (repository.solved(match.id(), 3 - player.slot()) == pack.size()) repository.finish(match.id(), now);
        }
        return new AttemptResult(verdict);
    }

    private State state(Match match, Player player, Instant now) {
        ensureActiveInvite(match, now);
        var friend = repository.players(match.id()).stream().filter(other -> other.slot() != player.slot()).findFirst();
        Phase phase = phase(match, now);
        Integer position = null;
        Integer packSize = null;
        Puzzle puzzle = null;
        Results results = null;
        LiveScore liveScore = null;
        if (phase == Phase.PLAYING || phase == Phase.FINISHED) {
            var pack = repository.pack(match.id());
            int friendSlot = friend.orElseThrow().slot();
            List<ScoringCounts> counts = match.pointsScoring() ? repository.scoringCounts(match.id()) : List.of();
            Scorecard yours = match.pointsScoring() ? POINTS.score(counts, player.slot()) : null;
            Scorecard theirs = match.pointsScoring() ? POINTS.score(counts, friendSlot) : null;
            int solved = yours == null ? repository.solved(match.id(), player.slot()) : yours.solved();
            int friendSolved = theirs == null ? repository.solved(match.id(), friendSlot) : theirs.solved();
            int score = yours == null ? solved : yours.points();
            int otherScore = theirs == null ? friendSolved : theirs.points();
            packSize = pack.size();
            if (phase == Phase.PLAYING) {
                liveScore = new LiveScore(new Standing(score, solved), new Standing(otherScore, friendSolved));
                if (solved < packSize) {
                    position = solved + 1;
                    Pinned pinned = pack.get(solved);
                    puzzle = puzzles.load(pinned.puzzleId(), pinned.version()).puzzle();
                }
            } else {
                var reviews = pack.stream().limit(solved + 1L).map(pinned -> {
                    var definition = puzzles.load(pinned.puzzleId(), pinned.version());
                    return new Review(pinned.puzzleId(), pinned.version(), definition.puzzle().title(), definition.solution());
                }).toList();
                Outcome outcome = score == otherScore ? Outcome.DRAW : score > otherScore ? Outcome.WIN : Outcome.LOSS;
                results = new Results(score, otherScore, outcome, reviews, yours, theirs);
            }
        }
        return new State(match.code(), phase, now, match.start(), match.end(), match.difficulty(), match.durationMinutes(), match.puzzleCount(),
            player.ready(), friend.isPresent(),
            friend.map(Player::ready).orElse(false), position, packSize, puzzle, results,
            friend.map(Player::username).orElse(null), match.pointsScoring() ? POINTS : null, liveScore);
    }

    private Match lock(String code) {
        return repository.lock(code).orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Invite not found."));
    }

    private Entry entry(Match match, Player player, String token, Instant now) {
        return new Entry(webOrigin + "/challenge/" + match.code(), token, state(match, player, now));
    }

    private void ensureActiveInvite(Match match, Instant now) {
        if (phase(match, now) == Phase.CANCELLED) {
            throw new ResponseStatusException(GONE, "This match was cancelled after a player left.");
        }
        if (match.start() == null && !now.isBefore(match.expiry())) {
            throw new ResponseStatusException(GONE, "This invite has expired.");
        }
    }

    private Phase phase(Match match, Instant now) {
        var deadline = repository.earliestResumeDeadline(match.id()).orElse(null);
        if (deadline != null && !now.isBefore(deadline) && (match.end() == null || deadline.isBefore(match.end()))) {
            return Phase.CANCELLED;
        }
        if (match.start() == null) return Phase.LOBBY;
        if (now.isBefore(match.start())) return Phase.COUNTDOWN;
        if (now.isBefore(match.end())) return Phase.PLAYING;
        return Phase.FINISHED;
    }

    private Player authenticate(List<Player> players, Participant participant) {
        if (participant.subject() != null) {
            return players.stream().filter(player -> participant.subject().equals(player.subject())).findFirst()
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Match not found."));
        }
        String token = participant.token();
        if (token != null && token.length() == 43) {
            String tokenHash = hash(token);
            return players.stream().filter(player -> player.subject() == null && matches(player, tokenHash)).findFirst()
                .orElseThrow(() -> new ResponseStatusException(UNAUTHORIZED, "Invalid participant token."));
        }
        throw new ResponseStatusException(UNAUTHORIZED, "A participant token is required.");
    }

    private boolean matches(Player player, String hash) {
        return MessageDigest.isEqual(player.hash().getBytes(StandardCharsets.UTF_8), hash.getBytes(StandardCharsets.UTF_8));
    }

    private String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private String randomToken(int size) {
        byte[] bytes = new byte[size];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MICROS);
    }
}
