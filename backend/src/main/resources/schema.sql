CREATE SCHEMA IF NOT EXISTS cp_puzzles;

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
