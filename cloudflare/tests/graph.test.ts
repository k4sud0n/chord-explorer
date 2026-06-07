import { describe, it, expect, beforeEach } from 'vitest';
import { createTestEnv, get, SAMPLE_GRAPH, TestEnv } from './helpers';

describe('GET /api/graph', () => {
  it('KV에 graph 데이터가 있으면 200 반환', async () => {
    const env = createTestEnv({ graphData: SAMPLE_GRAPH });
    const res = await get('/api/graph', env);
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data).toHaveProperty('nodes');
    expect(data).toHaveProperty('edges');
    expect(data).toHaveProperty('stats');
  });

  it('GraphResponse 구조 검증', async () => {
    const env = createTestEnv({ graphData: SAMPLE_GRAPH });
    const res = await get('/api/graph', env);
    const data = await res.json() as any;
    // nodes
    expect(Array.isArray(data.nodes)).toBe(true);
    expect(data.nodes[0]).toHaveProperty('id');
    expect(data.nodes[0]).toHaveProperty('title');
    expect(data.nodes[0]).toHaveProperty('artist');
    expect(data.nodes[0]).toHaveProperty('community');
    expect(data.nodes[0]).toHaveProperty('centrality');
    expect(data.nodes[0]).toHaveProperty('degree');
    // edges
    expect(Array.isArray(data.edges)).toBe(true);
    expect(data.edges[0]).toHaveProperty('source');
    expect(data.edges[0]).toHaveProperty('target');
    expect(data.edges[0]).toHaveProperty('weight');
    // stats
    expect(data.stats).toHaveProperty('num_songs');
    expect(data.stats).toHaveProperty('num_edges');
    expect(data.stats).toHaveProperty('num_communities');
  });

  it('실제 데이터 값 일치 확인', async () => {
    const env = createTestEnv({ graphData: SAMPLE_GRAPH });
    const res = await get('/api/graph', env);
    const data = await res.json() as any;
    expect(data.stats.num_songs).toBe(2);
    expect(data.stats.num_edges).toBe(1);
    expect(data.nodes.length).toBe(2);
    expect(data.edges.length).toBe(1);
  });

  it('KV가 비어있으면 503 반환', async () => {
    const env = createTestEnv(); // graphData 없음
    const res = await get('/api/graph', env);
    expect(res.status).toBe(503);
    const body = await res.json() as any;
    expect(body).toHaveProperty('detail');
  });

  it('503 응답에 안내 메시지 포함', async () => {
    const env = createTestEnv();
    const res = await get('/api/graph', env);
    const body = await res.json() as any;
    expect(body.detail).toMatch(/graph/i);
  });

  it('노드가 없는 그래프도 정상 반환', async () => {
    const emptyGraph = { nodes: [], edges: [], stats: { num_songs: 0, num_edges: 0, num_communities: 0 } };
    const env = createTestEnv({ graphData: emptyGraph });
    const res = await get('/api/graph', env);
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.nodes).toEqual([]);
    expect(data.edges).toEqual([]);
  });
});
