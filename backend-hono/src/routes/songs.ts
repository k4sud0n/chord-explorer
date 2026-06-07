import { Hono } from 'hono';
import type { DbInstance as DatabaseSync } from '../sqlite';
import type { SongSummary, SongDetail, ChordItem } from '../types';

type DbRow = Record<string, unknown>;

export function rowToSummary(row: DbRow): SongSummary {
  return {
    id: String(row.id),
    title: String(row.title),
    artist: String(row.artist),
    key: String(row.key ?? ''),
    mode: String(row.mode ?? ''),
    community_id: row.community_id != null ? Number(row.community_id) : -1,
    centrality: Number(row.centrality) || 0,
    degree: Number(row.degree) || 0,
    source: String(row.source ?? 'mcgill'),
  };
}

export function rowToDetail(row: DbRow): SongDetail {
  const rawChords: ChordItem[] = JSON.parse(String(row.raw_chords ?? '[]'));
  const normChords: string[] = JSON.parse(String(row.normalized_chords ?? '[]'));
  return {
    ...rowToSummary(row),
    normalized_chords: normChords,
    raw_chords: rawChords,
  };
}

export function createSongsRouter(db: DatabaseSync): Hono {
  const app = new Hono();

  // GET /api/songs?q=&limit=20&offset=0
  app.get('/', (c) => {
    const q = c.req.query('q');
    const limit = Math.min(parseInt(c.req.query('limit') ?? '20', 10), 100);
    const offset = Math.max(parseInt(c.req.query('offset') ?? '0', 10), 0);

    let rows: DbRow[];
    if (q) {
      // LIKE 메타문자 이스케이프: %, _, \ 를 \로 이스케이프 (SQLite ESCAPE '\')
      const escaped = q.replace(/([\\%_])/g, '\\$1');
      const like = `%${escaped}%`;
      rows = db
        .prepare(
          "SELECT * FROM songs WHERE (title LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\') ORDER BY centrality DESC LIMIT ? OFFSET ?",
        )
        .all(like, like, limit, offset) as DbRow[];
    } else {
      rows = db
        .prepare('SELECT * FROM songs ORDER BY centrality DESC LIMIT ? OFFSET ?')
        .all(limit, offset) as DbRow[];
    }

    return c.json(rows.map(rowToSummary));
  });

  // GET /api/songs/:id
  app.get('/:id', (c) => {
    const id = c.req.param('id');
    const row = db.prepare('SELECT * FROM songs WHERE id = ?').get(id) as DbRow | undefined;
    if (!row) {
      return c.json({ detail: `곡을 찾을 수 없습니다: ${id}` }, 404);
    }
    return c.json(rowToDetail(row));
  });

  return app;
}
