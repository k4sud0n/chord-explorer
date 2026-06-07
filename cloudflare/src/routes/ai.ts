import { Hono } from 'hono';
import { createHash } from 'node:crypto';
import type { Env } from '../index';
import { rowToSummary } from './songs';
import { ROOT_TO_SEMITONE } from './recommendations';
import { extractNgrams, jaccard, ngramToDisplay } from '../ngrams';
import type { ChordItem, SimilarSong, AiAnalysisResult } from '../types';

// ─── 상수 ─────────────────────────────────────────────────────────────────────

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

const QUALITY_MAP: Record<string, string> = {
  maj: 'maj', major: 'maj', '': 'maj',
  min: 'min', minor: 'min', m: 'min',
  '7': '7', dom7: '7',
  maj7: 'maj7', major7: 'maj7',
  min7: 'min7', minor7: 'min7', m7: 'min7',
  dim: 'dim', dim7: 'dim7', hdim7: 'hdim7',
  aug: 'aug', sus2: 'sus2', sus4: 'sus4',
};

// ─── 유틸리티 ─────────────────────────────────────────────────────────────────

function makeCacheKey(title: string, artist: string): string {
  return createHash('sha256')
    .update(`${title.trim().toLowerCase()}|${artist.trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 16);
}

function buildPrompt(title: string, artist: string): string {
  const ap = artist ? ` by "${artist}"` : '';
  return `Analyze the chord progression of "${title}"${ap}.

Respond with ONLY a JSON object. No explanation, no markdown, no extra text.

Example output:
{"artist":"BTS","key":"C","mode":"major","chords":["C:maj","A:min","F:maj","G:maj"]}

Rules:
- artist: the most well-known artist for this song
- key: one of C C# Db D D# Eb E F F# Gb G G# Ab A A# Bb B
- mode: major or minor
- chords: 4 to 12 chords in Harte notation e.g. C:maj A:min G:7 F:maj7 D:min7
- If the song is unknown: {"error":"unknown"}

JSON only:`;
}

function parseAiChords(
  chordStrs: string[],
  key: string,
): { rawChords: ChordItem[]; normChords: string[] } {
  const keySemitone = ROOT_TO_SEMITONE[key] ?? 0;
  const rawChords: ChordItem[] = [];
  const normChords: string[] = [];

  for (const chordStr of chordStrs) {
    let root: string;
    let quality: string;
    if (chordStr.includes(':')) {
      const [r, q] = chordStr.split(':', 2);
      root = r.trim();
      quality = q.split('/')[0].trim().toLowerCase();
    } else {
      const m = chordStr.trim().match(/^([A-G][b#]?)(.*)/);
      if (!m) continue;
      root = m[1];
      quality = m[2].toLowerCase().trim();
    }
    if (ROOT_TO_SEMITONE[root] === undefined) continue;
    const canonical = QUALITY_MAP[quality] ?? 'maj';
    rawChords.push({ root, quality: canonical });
    const interval = ((ROOT_TO_SEMITONE[root] - keySemitone) % 12 + 12) % 12;
    normChords.push(`${interval}:${canonical}`);
  }

  return { rawChords, normChords };
}

/** n-gram 역색인으로 유사곡 검색 (인메모리 캐시 대신 D1 사용) */
async function findSimilarSongs(
  db: D1Database,
  normChords: string[],
  limit: number,
): Promise<SimilarSong[]> {
  const queryNgrams = extractNgrams(normChords, 2);
  if (queryNgrams.size === 0) return [];

  const queryNgramArr = [...queryNgrams];
  const ph1 = queryNgramArr.map(() => '?').join(',');
  const { results: candidates } = await db
    .prepare(`SELECT DISTINCT song_id FROM song_ngrams WHERE n = 2 AND ngram IN (${ph1})`)
    .bind(...queryNgramArr)
    .all<{ song_id: string }>();

  if (candidates.length === 0) return [];

  const ids = candidates.map((r) => r.song_id);
  const ph2 = ids.map(() => '?').join(',');
  const { results: rows } = await db
    .prepare(`SELECT id, title, artist, key, mode, community_id, centrality, degree, source, normalized_chords FROM songs WHERE id IN (${ph2})`)
    .bind(...ids)
    .all<Record<string, unknown>>();

  const results: SimilarSong[] = [];
  for (const row of rows) {
    const prog: string[] = JSON.parse(String(row.normalized_chords ?? '[]'));
    const songNgrams = extractNgrams(prog, 2);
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
  return results.slice(0, limit);
}

async function persistAiSong(
  db: D1Database,
  cacheKey: string,
  title: string,
  artist: string,
  key: string,
  mode: string,
  rawChords: ChordItem[],
  normChords: string[],
): Promise<void> {
  const songId = `ai_${cacheKey}`;
  const exists = await db.prepare('SELECT 1 FROM songs WHERE id = ?').bind(songId).first();
  if (exists) return;

  await db.prepare(
    `INSERT INTO songs (id, title, artist, key, mode, normalized_chords, raw_chords,
     community_id, centrality, degree, source) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    songId, title, artist, key, mode,
    JSON.stringify(normChords),
    JSON.stringify(rawChords),
    -1, 0.0, 0, 'ai',
  ).run();

  await db.prepare('UPDATE ai_cache SET saved_to_songs = 1 WHERE cache_key = ?').bind(cacheKey).run();

  // song_ngrams 역색인 갱신
  const stmts = [];
  for (const n of [2, 3] as const) {
    const ngrams = extractNgrams(normChords, n);
    for (const ngram of ngrams) {
      stmts.push(
        db.prepare('INSERT OR IGNORE INTO song_ngrams (song_id, ngram, n) VALUES (?,?,?)')
          .bind(songId, ngram, n),
      );
    }
  }
  if (stmts.length > 0) {
    // D1 batch로 한 번에 처리
    await db.batch(stmts);
  }
}

// ─── rate limiting ─────────────────────────────────────────────────────────────

async function checkKvRate(kv: KVNamespace, key: string, limit: number): Promise<boolean> {
  const windowKey = `rl:${key}:${Math.floor(Date.now() / 60_000)}`;
  const current = parseInt((await kv.get(windowKey)) ?? '0', 10);
  if (current >= limit) return false;
  await kv.put(windowKey, String(current + 1), { expirationTtl: 120 });
  return true;
}

// ─── 라우터 ───────────────────────────────────────────────────────────────────

export const aiRouter = new Hono<{ Bindings: Env }>();

aiRouter.post('/analyze', async (c) => {
  if (!c.env.OPENROUTER_API_KEY)
    return c.json({ detail: 'OPENROUTER_API_KEY 시크릿이 설정되지 않았습니다.' }, 503);

  let body: Record<string, unknown>;
  try { body = await c.req.json() as Record<string, unknown>; }
  catch { return c.json({ detail: '유효하지 않은 요청 형식입니다.' }, 400); }

  const title = String(body.title ?? '').trim();
  const artist = String(body.artist ?? '').trim();
  const saveToDb = !!body.save_to_db;
  const limit = Math.min(parseInt(c.req.query('limit') ?? '10', 10), 30);

  if (!title) return c.json({ detail: 'title은 필수입니다.' }, 422);

  const cacheKey = makeCacheKey(title, artist);

  // 1. 캐시 확인
  const cached = await c.env.DB
    .prepare('SELECT * FROM ai_cache WHERE cache_key = ?')
    .bind(cacheKey)
    .first<Record<string, unknown>>();

  let rawChords: ChordItem[];
  let normChords: string[];
  let key: string;
  let mode: string;
  let modelUsed: string;
  let wasCached: boolean;
  let finalArtist = artist;

  if (cached) {
    rawChords  = JSON.parse(String(cached.raw_chords ?? '[]'));
    normChords = JSON.parse(String(cached.normalized_chords ?? '[]'));
    key        = String(cached.key ?? 'C');
    mode       = String(cached.mode ?? 'major');
    modelUsed  = String(cached.model_used ?? c.env.OPENROUTER_MODEL);
    wasCached  = true;
  } else {
    // 2. rate limit (IP 기반)
    const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
    if (!(await checkKvRate(c.env.RATE_KV, `ai:${ip}`, 20)))
      return c.json({ detail: '분당 요청 초과 (20회 한도). 잠시 후 다시 시도하세요.' }, 429);

    // 3. OpenRouter 호출
    let resp: Response;
    try {
      resp = await fetch(OPENROUTER_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${c.env.OPENROUTER_API_KEY}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://chord-explorer',
          'X-Title': 'Chord Explorer',
        },
        body: JSON.stringify({
          model: c.env.OPENROUTER_MODEL,
          messages: [
            { role: 'system', content: 'You are a music theory API. Respond with ONLY valid JSON.' },
            { role: 'user', content: buildPrompt(title, artist) },
          ],
          max_tokens: 200,
          temperature: 0.0,
          response_format: { type: 'json_object' },
        }),
        signal: AbortSignal.timeout(25_000),
      });
    } catch (e: unknown) {
      const err = e as { name?: string; message?: string };
      if (err?.name === 'TimeoutError')
        return c.json({ detail: 'OpenRouter 응답 시간 초과' }, 504);
      return c.json({ detail: `OpenRouter 연결 오류: ${err?.message ?? ''}` }, 502);
    }

    if (resp.status === 429) return c.json({ detail: 'OpenRouter rate limit 초과.' }, 429);
    if (!resp.ok) return c.json({ detail: `OpenRouter 오류: HTTP ${resp.status}` }, 502);

    let respData: Record<string, unknown>;
    try { respData = await resp.json() as Record<string, unknown>; }
    catch { return c.json({ detail: 'OpenRouter 응답 파싱 오류' }, 502); }

    const choices = respData?.choices as Array<Record<string, unknown>> | undefined;
    if (!choices?.length) return c.json({ detail: 'OpenRouter 빈 응답' }, 502);

    let content = String((choices[0]?.message as Record<string, unknown>)?.content ?? '').trim();

    // 마크다운 코드 펜스 제거
    if (content.includes('```')) {
      for (const part of content.split('```')) {
        const s = part.trim().replace(/^json/, '').trim();
        if (s.startsWith('{')) { content = s; break; }
      }
    }
    if (!content.startsWith('{')) {
      const m = content.match(/\{[^{}]*"key"[^{}]*"chords"[^{}]*\}/s)
        || content.match(/\{.*?\}/s);
      content = m ? m[0] : content;
    }

    let aiResult: Record<string, unknown>;
    try { aiResult = JSON.parse(content) as Record<string, unknown>; }
    catch { return c.json({ detail: `AI 응답 파싱 실패: ${content.slice(0, 200)}` }, 502); }

    if (aiResult.error) return c.json({ detail: `AI가 곡을 찾지 못했습니다: ${title}` }, 404);

    key       = String(aiResult.key ?? 'C');
    mode      = String(aiResult.mode ?? 'major');
    const chordStrs = (aiResult.chords as string[]) ?? [];
    const aiArtist = String(aiResult.artist ?? '').trim();
    if (aiArtist && !artist) finalArtist = aiArtist;
    modelUsed = c.env.OPENROUTER_MODEL;
    wasCached = false;

    const parsed = parseAiChords(chordStrs, key);
    rawChords  = parsed.rawChords;
    normChords = parsed.normChords;

    // 4. ai_cache 저장
    await c.env.DB.prepare(
      `INSERT OR REPLACE INTO ai_cache
       (cache_key, title, artist, raw_chords, normalized_chords, key, mode, model_used, created_at)
       VALUES (?,?,?,?,?,?,?,?,datetime('now'))`,
    ).bind(
      cacheKey, title, finalArtist,
      JSON.stringify(rawChords),
      JSON.stringify(normChords),
      key, mode, modelUsed,
    ).run();
  }

  // 5. 유사곡 검색
  const similarSongs = await findSimilarSongs(c.env.DB, normChords, limit);

  // 6. DB 저장 옵션
  if (saveToDb && !wasCached) {
    await persistAiSong(c.env.DB, cacheKey, title, finalArtist, key, mode, rawChords, normChords);
  }

  const result: AiAnalysisResult = {
    title, artist: finalArtist, key, mode,
    raw_chords: rawChords,
    normalized_chords: normChords,
    similar_songs: similarSongs,
    model_used: modelUsed,
    cached: wasCached,
    source: 'ai',
  };

  return c.json(result);
});
