import { DatabaseSync } from '../src/sqlite';

// ─── DB 스키마 ──────────────────────────────────────────────────────────────────

const SCHEMA = `
  CREATE TABLE songs (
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

  CREATE TABLE edges (
    source        TEXT,
    target        TEXT,
    weight        REAL,
    shared_bigrams TEXT
  );

  CREATE TABLE ai_cache (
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
`;

// ─── 테스트 데이터 ──────────────────────────────────────────────────────────────
//
// song-1, song-2: community 0  (유사곡 쌍)
// song-3, song-4: community 1  (브릿지 후보)
//
// 공통 진행: ["0:maj","9:min","5:maj","7:maj"]  → I vi IV V (팝 기본 진행)

const TEST_SONGS = [
  {
    id: 'song-1',
    title: 'Dynamite',
    artist: 'BTS',
    key: 'B',
    mode: 'major',
    normalized_chords: JSON.stringify(['0:maj', '9:min', '5:maj', '7:maj']),
    raw_chords: JSON.stringify([
      { root: 'B', quality: 'maj' }, { root: 'G#', quality: 'min' },
      { root: 'E', quality: 'maj' }, { root: 'F#', quality: 'maj' },
    ]),
    community_id: 0,
    centrality: 0.8,
    degree: 5,
    source: 'mcgill',
  },
  {
    id: 'song-2',
    title: 'Shape of You',
    artist: 'Ed Sheeran',
    key: 'Eb',
    mode: 'minor',
    normalized_chords: JSON.stringify(['9:min', '0:maj', '5:maj', '7:maj']),
    raw_chords: JSON.stringify([
      { root: 'C#', quality: 'min' }, { root: 'Eb', quality: 'maj' },
      { root: 'Ab', quality: 'maj' }, { root: 'Bb', quality: 'maj' },
    ]),
    community_id: 0,
    centrality: 0.6,
    degree: 4,
    source: 'mcgill',
  },
  {
    id: 'song-3',
    title: 'Hotel California',
    artist: 'Eagles',
    key: 'B',
    mode: 'minor',
    normalized_chords: JSON.stringify(['0:min', '7:maj', '3:maj', '10:maj']),
    raw_chords: JSON.stringify([
      { root: 'B', quality: 'min' }, { root: 'F#', quality: 'maj' },
      { root: 'D', quality: 'maj' }, { root: 'A', quality: 'maj' },
    ]),
    community_id: 1,
    centrality: 0.4,
    degree: 3,
    source: 'mcgill',
  },
  {
    id: 'song-4',
    title: 'Yesterday',
    artist: 'Beatles',
    key: 'F',
    mode: 'major',
    normalized_chords: JSON.stringify(['0:maj', '4:min', '7:maj', '3:maj']),
    raw_chords: JSON.stringify([
      { root: 'F', quality: 'maj' }, { root: 'A', quality: 'min' },
      { root: 'C', quality: 'maj' }, { root: 'A', quality: 'maj' },
    ]),
    community_id: 1,
    centrality: 0.3,
    degree: 2,
    source: 'mcgill',
  },
];

const TEST_EDGES = [
  {
    source: 'song-1',
    target: 'song-2',
    weight: 0.75,
    shared_bigrams: JSON.stringify(['0:maj→9:min', '9:min→5:maj', '5:maj→7:maj']),
  },
  {
    source: 'song-1',
    target: 'song-3',
    weight: 0.15,
    shared_bigrams: JSON.stringify(['0:maj→9:min']),
  },
];

// ─── 팩토리 ────────────────────────────────────────────────────────────────────

export function createTestDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);

  const insertSong = db.prepare(
    'INSERT INTO songs VALUES (?,?,?,?,?,?,?,?,?,?,?)',
  );
  for (const s of TEST_SONGS) {
    insertSong.run(
      s.id, s.title, s.artist, s.key, s.mode,
      s.normalized_chords, s.raw_chords,
      s.community_id, s.centrality, s.degree, s.source,
    );
  }

  const insertEdge = db.prepare('INSERT INTO edges VALUES (?,?,?,?)');
  for (const e of TEST_EDGES) {
    insertEdge.run(e.source, e.target, e.weight, e.shared_bigrams);
  }

  return db;
}

export const GRAPH_JSON = JSON.stringify({
  nodes: [
    { id: 'song-1', title: 'Dynamite', artist: 'BTS', community: 0, centrality: 0.8, degree: 5 },
    { id: 'song-2', title: 'Shape of You', artist: 'Ed Sheeran', community: 0, centrality: 0.6, degree: 4 },
    { id: 'song-3', title: 'Hotel California', artist: 'Eagles', community: 1, centrality: 0.4, degree: 3 },
  ],
  edges: [
    { source: 'song-1', target: 'song-2', weight: 0.75 },
    { source: 'song-1', target: 'song-3', weight: 0.15 },
  ],
  stats: { num_songs: 4, num_edges: 2, num_communities: 2 },
});
