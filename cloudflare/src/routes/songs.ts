import { Hono } from 'hono';
import type { Env } from '../index';
import type { SongSummary, SongDetail, ChordItem } from '../types';

type Row = Record<string, unknown>;

export function rowToSummary(row: Row): SongSummary {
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

export function rowToDetail(row: Row): SongDetail {
  const rawChords: ChordItem[] = JSON.parse(String(row.raw_chords ?? '[]'));
  const normChords: string[] = JSON.parse(String(row.normalized_chords ?? '[]'));
  return { ...rowToSummary(row), normalized_chords: normChords, raw_chords: rawChords };
}

export const songsRouter = new Hono<{ Bindings: Env }>();

// GET /api/songs?q=&limit=20&offset=0
songsRouter.get('/', async (c) => {
  const q = c.req.query('q');
  const limit = Math.min(parseInt(c.req.query('limit') ?? '20', 10), 100);
  const offset = Math.max(parseInt(c.req.query('offset') ?? '0', 10), 0);

  let d1result: D1Result<Row>;
  if (q) {
    const escaped = q.replace(/([\\%_])/g, '\\$1');
    const like = `%${escaped}%`;
    d1result = await c.env.DB
      .prepare("SELECT * FROM songs WHERE (title LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\') ORDER BY centrality DESC LIMIT ? OFFSET ?")
      .bind(like, like, limit, offset)
      .all<Row>();
  } else {
    d1result = await c.env.DB
      .prepare('SELECT * FROM songs ORDER BY centrality DESC LIMIT ? OFFSET ?')
      .bind(limit, offset)
      .all<Row>();
  }

  return c.json(d1result.results.map(rowToSummary));
});

// GET /api/songs/:id
songsRouter.get('/:id', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB
    .prepare('SELECT * FROM songs WHERE id = ?')
    .bind(id)
    .first<Row>();

  if (!row) return c.json({ detail: `곡을 찾을 수 없습니다: ${id}` }, 404);
  return c.json(rowToDetail(row));
});
