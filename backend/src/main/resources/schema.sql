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

CREATE TABLE IF NOT EXISTS account_sessions (
    token_hash text PRIMARY KEY,
    google_subject text NOT NULL,
    expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS account_sessions_expiry ON account_sessions (expires_at);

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
    ADD COLUMN IF NOT EXISTS duration_minutes integer NOT NULL DEFAULT 3 CHECK (duration_minutes IN (3, 5, 10)),
    ADD COLUMN IF NOT EXISTS puzzle_count integer NOT NULL DEFAULT 5 CHECK (puzzle_count BETWEEN 1 AND 10),
    ADD COLUMN IF NOT EXISTS points_scoring boolean NOT NULL DEFAULT false;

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

ALTER TABLE challenge_players ADD COLUMN IF NOT EXISTS player_id uuid REFERENCES players;
ALTER TABLE challenge_players ADD COLUMN IF NOT EXISTS guest_id uuid;
ALTER TABLE challenge_players ADD COLUMN IF NOT EXISTS history_google_subject text;
CREATE UNIQUE INDEX IF NOT EXISTS challenge_account_slot ON challenge_players (challenge_id, player_id)
    WHERE player_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS challenge_players_history_account ON challenge_players (player_id) WHERE player_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS challenge_players_history_guest ON challenge_players (guest_id) WHERE guest_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS challenge_players_history_subject ON challenge_players (history_google_subject)
    WHERE history_google_subject IS NOT NULL;

CREATE TABLE IF NOT EXISTS practice_solves (
    player_key text NOT NULL,
    puzzle_id text NOT NULL REFERENCES puzzles,
    PRIMARY KEY (player_key, puzzle_id)
);

CREATE TABLE IF NOT EXISTS friend_invites (
    invite_id uuid PRIMARY KEY,
    sender_id uuid NOT NULL REFERENCES players,
    recipient_id uuid NOT NULL REFERENCES players,
    difficulty text NOT NULL CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD', 'MIXED')),
    duration_minutes integer NOT NULL CHECK (duration_minutes IN (3, 5, 10)),
    status text NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED')),
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    challenge_id uuid UNIQUE REFERENCES challenges,
    CHECK (sender_id <> recipient_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS friend_invites_pending_pair
    ON friend_invites (LEAST(sender_id, recipient_id), GREATEST(sender_id, recipient_id))
    WHERE status = 'PENDING';
ALTER TABLE friend_invites ADD COLUMN IF NOT EXISTS puzzle_count integer NOT NULL DEFAULT 5
    CHECK (puzzle_count BETWEEN 1 AND 10);
CREATE INDEX IF NOT EXISTS friend_invites_sender ON friend_invites (sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS friend_invites_recipient ON friend_invites (recipient_id, created_at DESC);
