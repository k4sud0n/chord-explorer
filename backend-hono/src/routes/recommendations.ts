import { Hono } from 'hono';
import type { DbInstance as DatabaseSync } from '../sqlite';
import { rowToSummary } from './songs';
import { extractNgrams, jaccard, getNgramsCache, getTrigramsCache, ngramToDisplay } from '../ngrams';
import type { SimilarSong } from '../types';

// ─── 상수 & 공유 상태 ─────────────────────────────────────────────────────────

export const ROOT_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};

const ANALYZE_RATE_LIMIT = 30;
let analyzeTimestamps: number[] = [];

/** 테스트용: rate-limit 타임스탬프 초기화 */
export function resetAnalyzeRateLimit(): void {
  analyzeTimestamps = [];
}

// ─── 유틸리티 ─────────────────────────────────────────────────────────────────

function checkAnalyzeRate(): boolean {
  const now = Date.now();
  analyzeTimestamps = analyzeTimestamps.filter((t) => t > now - 60_000);
  if (analyzeTimestamps.length >= ANALYZE_RATE_LIMIT) return false;
  analyzeTimestamps.push(now);
  return true;
}

export function normalizeChordSimple(chordStr: string, keySemitone: number): string {
  const str = chordStr.trim();
  const m = str.match(/^([A-G][b#]?)(.*)/);
  if (!m) return '';
  const root = m[1];
  const rest = m[2].toLowerCase();
  if (ROOT_TO_SEMITONE[root] === undefined) return '';
  const interval = ((ROOT_TO_SEMITONE[root] - keySemitone) % 12 + 12) % 12;
  let quality: string;
  if (rest.includes('maj7')) quality = 'maj7';
  else if (rest.includes('min7') || rest.includes('m7')) quality = 'min7';
  else if (rest.includes('7')) quality = '7';
  else if (rest.includes('m') && !rest.includes('maj')) quality = 'min';
  else quality = 'maj';
  return `${interval}:${quality}`;
}

// ─── 라우터 팩토리 ─────────────────────────────────────────────────────────────

export function createRecommendationsRouter(db: DatabaseSync): Hono {
  const app = new Hono();

  // GET /api/songs/:id/similar
  app.get('/songs/:id/similar', (c) => {
    const songId = c.req.param('id');
    const limit = Math.min(parseInt(c.req.query('limit') ?? '10', 10), 50);

    const songRow = db.prepare('SELECT * FROM songs WHERE id = ?').get(songId) as Record<string, unknown> | undefined;
    if (!songRow) return c.json({ detail: `곡을 찾을 수 없습니다: ${songId}` }, 404);

    const targetCommunity = songRow.community_id;
    const edges = db
      .prepare('SELECT * FROM edges WHERE source = ? OR target = ? ORDER BY weight DESC LIMIT ?')
      .all(songId, songId, limit * 3) as Record<string, unknown>[];

    const otherIds: string[] = [];
    const seen = new Set<string>();
    for (const edge of edges) {
      const otherId = String(edge.source === songId ? edge.target : edge.source);
      if (!seen.has(otherId)) { seen.add(otherId); otherIds.push(otherId); }
    }
    if (otherIds.length === 0) return c.json([]);

    const ph = otherIds.map(() => '?').join(',');
    const otherRows = db
      .prepare(`SELECT * FROM songs WHERE id IN (${ph})`)
      .all(...otherIds) as Record<string, unknown>[];
    const otherMap = new Map(otherRows.map((r) => [String(r.id), r]));

    const results: SimilarSong[] = [];
    const resultIds = new Set<string>();
    for (const edge of edges) {
      const otherId = String(edge.source === songId ? edge.target : edge.source);
      const otherRow = otherMap.get(otherId);
      if (!otherRow || resultIds.has(otherId)) continue;
      resultIds.add(otherId);
      const shared: string[] = JSON.parse(String(edge.shared_bigrams ?? '[]'));
      results.push({
        song: rowToSummary(otherRow),
        similarity: Math.round(Number(edge.weight) * 10_000) / 10_000,
        shared_bigrams: shared.slice(0, 10),
        is_bridge: otherRow.community_id !== targetCommunity,
      });
      if (results.length >= limit) break;
    }

    return c.json(results);
  });

  // GET /api/songs/:id/bridge
  app.get('/songs/:id/bridge', (c) => {
    const songId = c.req.param('id');
    const limit = Math.min(parseInt(c.req.query('limit') ?? '5', 10), 20);

    const songRow = db.prepare('SELECT * FROM songs WHERE id = ?').get(songId) as Record<string, unknown> | undefined;
    if (!songRow) return c.json({ detail: `곡을 찾을 수 없습니다: ${songId}` }, 404);

    const targetCommunity = Number(songRow.community_id);
    const bridgeRows = db
      .prepare('SELECT * FROM songs WHERE community_id != ? AND community_id >= 0 ORDER BY centrality DESC LIMIT ?')
      .all(targetCommunity, limit * 3) as Record<string, unknown>[];

    if (bridgeRows.length === 0) return c.json([]);

    const bridgeIds = bridgeRows.map((r) => String(r.id));
    const ph = bridgeIds.map(() => '?').join(',');
    const edgeRows = db
      .prepare(
        `SELECT * FROM edges WHERE (source = ? AND target IN (${ph})) OR (target = ? AND source IN (${ph}))`,
      )
      .all(songId, ...bridgeIds, songId, ...bridgeIds) as Record<string, unknown>[];

    const edgeMap = new Map<string, Record<string, unknown>>();
    for (const e of edgeRows) {
      const other = String(e.source === songId ? e.target : e.source);
      edgeMap.set(other, e);
    }

    const results: SimilarSong[] = [];
    for (const br of bridgeRows) {
      const edge = edgeMap.get(String(br.id));
      const sim = edge ? Math.round(Number(edge.weight) * 10_000) / 10_000 : 0;
      const shared: string[] = edge ? (JSON.parse(String(edge.shared_bigrams ?? '[]')) as string[]).slice(0, 5) : [];
      results.push({ song: rowToSummary(br), similarity: sim, shared_bigrams: shared, is_bridge: true });
      if (results.length >= limit) break;
    }

    results.sort((a, b) => b.song.centrality - a.song.centrality);
    return c.json(results);
  });

  // POST /api/analyze
  app.post('/analyze', async (c) => {
    let body: unknown;
    try { body = await c.req.json(); }
    catch { return c.json({ detail: '유효하지 않은 요청 형식입니다.' }, 400); }

    const { chords, key = 'C', ngram } = body as Record<string, unknown>;
    const n = Math.max(2, Math.min(3, parseInt(String(ngram ?? '2'), 10)));
    const limit = Math.min(parseInt(c.req.query('limit') ?? '10', 10), 50);

    if (!Array.isArray(chords) || chords.length === 0) {
      return c.json({ detail: '코드가 필요합니다.' }, 422);
    }
    if (chords.length > 64) {
      return c.json({ detail: '코드 개수가 64를 초과합니다.' }, 422);
    }
    for (const ch of chords) {
      if (typeof ch !== 'string' || ch.length > 20) {
        return c.json({ detail: '코드 형식이 올바르지 않습니다.' }, 422);
      }
    }

    if (!checkAnalyzeRate()) {
      return c.json({ detail: '분당 분석 요청이 너무 많습니다. 잠시 후 다시 시도하세요.' }, 429);
    }

    const keySemitone = ROOT_TO_SEMITONE[String(key)] ?? 0;
    const normalized: string[] = [];
    for (const chord of chords as string[]) {
      const nc = normalizeChordSimple(chord, keySemitone);
      if (nc && (normalized.length === 0 || normalized[normalized.length - 1] !== nc)) {
        normalized.push(nc);
      }
    }

    const queryNgrams = extractNgrams(normalized, n);
    if (queryNgrams.size === 0) return c.json([]);

    const cache = n === 2 ? getNgramsCache(db) : getTrigramsCache(db);
    const candidateIds = [...cache.entries()]
      .filter(([, ng]) => { for (const item of queryNgrams) if (ng.has(item)) return true; return false; })
      .map(([id]) => id);

    if (candidateIds.length === 0) return c.json([]);

    const ph = candidateIds.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT id, title, artist, key, mode, community_id, centrality, degree, source, normalized_chords FROM songs WHERE id IN (${ph})`,
      )
      .all(...candidateIds) as Record<string, unknown>[];

    const results: SimilarSong[] = [];
    for (const row of rows) {
      const prog: string[] = JSON.parse(String(row.normalized_chords ?? '[]'));
      const songNgrams = extractNgrams(prog, n);
      const score = jaccard(queryNgrams, songNgrams);
      if (score > 0) {
        const sharedRaw = [...queryNgrams].filter((x) => songNgrams.has(x));
        results.push({
          song: rowToSummary(row),
          similarity: Math.round(score * 10_000) / 10_000,
          shared_bigrams: sharedRaw.slice(0, 10).map(ngramToDisplay),
          is_bridge: false,
        });
      }
    }

    results.sort((a, b) => b.similarity - a.similarity);
    return c.json(results.slice(0, limit));
  });

  return app;
}
