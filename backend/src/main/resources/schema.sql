CREATE SCHEMA IF NOT EXISTS cp_puzzles;

CREATE TABLE IF NOT EXISTS players (
    player_id uuid PRIMARY KEY,
    google_subject text NOT NULL UNIQUE,
    username text NOT NULL,
    display_name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT players_username_format CHECK (username ~ '^[A-Za-z0-9_]{3,20}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS players_username_lower
    ON players (lower(username));

CREATE TABLE IF NOT EXISTS puzzles (
    puzzle_id text PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS puzzle_versions (
    puzzle_id text REFERENCES puzzles,
    version integer CHECK (version > 0),
    public_content jsonb NOT NULL,
    grading_data jsonb NOT NULL,
    PRIMARY KEY (puzzle_id, version)
);

CREATE TABLE IF NOT EXISTS challenges (
    challenge_id uuid PRIMARY KEY,
    code text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL,
    invite_expires_at timestamptz NOT NULL,
    starts_at timestamptz,
    ends_at timestamptz
);

ALTER TABLE challenges
    ADD COLUMN IF NOT EXISTS difficulty text CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD', 'MIXED')),
    ADD COLUMN IF NOT EXISTS duration_minutes integer NOT NULL DEFAULT 3 CHECK (duration_minutes IN (3, 5, 10));

CREATE TABLE IF NOT EXISTS challenge_puzzles (
    challenge_id uuid REFERENCES challenges,
    position integer CHECK (position > 0),
    puzzle_id text NOT NULL,
    version integer NOT NULL,
    PRIMARY KEY (challenge_id, position),
    FOREIGN KEY (puzzle_id, version) REFERENCES puzzle_versions
);

CREATE TABLE IF NOT EXISTS challenge_players (
    challenge_id uuid REFERENCES challenges,
    slot integer CHECK (slot IN (1, 2)),
    token_hash text NOT NULL,
    joined_at timestamptz NOT NULL,
    ready_at timestamptz,
    PRIMARY KEY (challenge_id, slot)
);

ALTER TABLE challenge_players ADD COLUMN IF NOT EXISTS resume_until timestamptz;

CREATE TABLE IF NOT EXISTS challenge_attempts (
    challenge_id uuid,
    slot integer,
    position integer NOT NULL,
    attempt_id uuid,
    answer jsonb NOT NULL,
    verdict text NOT NULL,
    submitted_at timestamptz NOT NULL,
    PRIMARY KEY (challenge_id, slot, attempt_id),
    FOREIGN KEY (challenge_id, slot) REFERENCES challenge_players,
    FOREIGN KEY (challenge_id, position) REFERENCES challenge_puzzles
);

CREATE UNIQUE INDEX IF NOT EXISTS challenge_correct_position
    ON challenge_attempts (challenge_id, slot, position) WHERE verdict = 'CORRECT';

CREATE TABLE IF NOT EXISTS puzzle_votes (
    guest_id uuid,
    puzzle_id text,
    version integer,
    value text NOT NULL CHECK (value IN ('UP', 'DOWN')),
    PRIMARY KEY (guest_id, puzzle_id, version),
    FOREIGN KEY (puzzle_id, version) REFERENCES puzzle_versions
);

CREATE TABLE IF NOT EXISTS puzzle_reports (
    guest_id uuid,
    puzzle_id text,
    version integer,
    answer jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (guest_id, puzzle_id, version, answer),
    FOREIGN KEY (puzzle_id, version) REFERENCES puzzle_versions
);
