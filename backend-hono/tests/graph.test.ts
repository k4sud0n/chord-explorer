import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { createApp } from '../src/app';
import { createTestDb, GRAPH_JSON } from './helpers';
import { resetNgramCache } from '../src/ngrams';
import { writeFileSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

let db: Database.Database;
let graphDir: string;
let graphPath: string;

beforeEach(() => {
  db = createTestDb();
  resetNgramCache();
  graphDir = mkdtempSync(join(tmpdir(), 'chord-test-'));
  graphPath = join(graphDir, 'graph.json');
});

afterEach(() => {
  db.close();
  rmSync(graphDir, { recursive: true, force: true });
});

function app() {
  return createApp({ db, graphPath });
}

// ─────────────────────────────────────────────────────────────────────────────

describe('GET /api/graph', () => {
  it('graph.json이 있으면 200과 그래프 데이터 반환', async () => {
    writeFileSync(graphPath, GRAPH_JSON);

    const res = await app().request('/api/graph');
    expect(res.status).toBe(200);

    const body = await res.json() as Record<string, unknown>;
    expect(Array.isArray(body.nodes)).toBe(true);
    expect(Array.isArray(body.edges)).toBe(true);
    expect(body.stats).toBeTruthy();
  });

  it('nodes 배열에 올바른 필드 포함', async () => {
    writeFileSync(graphPath, GRAPH_JSON);

    const res = await app().request('/api/graph');
    const body = await res.json() as { nodes: Array<Record<string, unknown>> };
    const node = body.nodes[0];
    expect(node).toHaveProperty('id');
    expect(node).toHaveProperty('title');
    expect(node).toHaveProperty('artist');
    expect(node).toHaveProperty('community');
    expect(node).toHaveProperty('centrality');
    expect(node).toHaveProperty('degree');
  });

  it('edges 배열에 올바른 필드 포함', async () => {
    writeFileSync(graphPath, GRAPH_JSON);

    const res = await app().request('/api/graph');
    const body = await res.json() as { edges: Array<Record<string, unknown>> };
    const edge = body.edges[0];
    expect(edge).toHaveProperty('source');
    expect(edge).toHaveProperty('target');
    expect(edge).toHaveProperty('weight');
  });

  it('stats에 num_songs, num_edges, num_communities 포함', async () => {
    writeFileSync(graphPath, GRAPH_JSON);

    const res = await app().request('/api/graph');
    const body = await res.json() as { stats: Record<string, unknown> };
    expect(body.stats).toHaveProperty('num_songs');
    expect(body.stats).toHaveProperty('num_edges');
    expect(body.stats).toHaveProperty('num_communities');
  });

  it('graph.json 없으면 503', async () => {
    // graphPath가 존재하지 않는 상태
    const res = await app().request('/api/graph');
    expect(res.status).toBe(503);
  });

  it('graph.json 내용이 정확히 반환됨', async () => {
    writeFileSync(graphPath, GRAPH_JSON);

    const res = await app().request('/api/graph');
    const body = await res.json() as { nodes: unknown[]; edges: unknown[]; stats: { num_songs: number } };
    expect(body.nodes.length).toBe(3);
    expect(body.edges.length).toBe(2);
    expect(body.stats.num_songs).toBe(4);
  });
});
