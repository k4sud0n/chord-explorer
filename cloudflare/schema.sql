CREATE TABLE IF NOT EXISTS songs (
    id                TEXT PRIMARY KEY,
    title             TEXT,
    artist            TEXT,
    key               TEXT,
    mode              TEXT,
    normalized_chords TEXT,
    raw_chords        TEXT,
    community_id      INTEGER,
    centrality        REAL,
    degree            INTEGER,
    source            TEXT DEFAULT 'mcgill'
);

CREATE TABLE IF NOT EXISTS edges (
    source         TEXT,
    target         TEXT,
    weight         REAL,
    shared_bigrams TEXT
);

CREATE TABLE IF NOT EXISTS ai_cache (
    cache_key         TEXT PRIMARY KEY,
    title             TEXT,
    artist            TEXT,
    raw_chords        TEXT,
    normalized_chords TEXT,
    key               TEXT,
    mode              TEXT,
    model_used        TEXT,
    created_at        TEXT,
    saved_to_songs    INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS song_ngrams (
    song_id TEXT,
    ngram   TEXT,
    n       INTEGER,
    PRIMARY KEY (song_id, ngram, n)
);

CREATE INDEX IF NOT EXISTS idx_songs_title      ON songs(title);
CREATE INDEX IF NOT EXISTS idx_songs_artist     ON songs(artist);
CREATE INDEX IF NOT EXISTS idx_songs_centrality ON songs(centrality DESC);
CREATE INDEX IF NOT EXISTS idx_edges_source     ON edges(source);
CREATE INDEX IF NOT EXISTS idx_edges_target     ON edges(target);
CREATE INDEX IF NOT EXISTS idx_song_ngrams_n_ngram ON song_ngrams(n, ngram);
