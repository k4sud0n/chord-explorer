import { Hono } from 'hono';
import type { Env } from '../index';
import type { GraphResponse } from '../types';

export const graphRouter = new Hono<{ Bindings: Env }>();

// GET /api/graph
// graph.json은 배포 전 KV에 업로드:
//   npx wrangler kv key put --namespace-id=<ID> graph < backend/data/processed/graph.json
graphRouter.get('/', async (c) => {
  const data = await c.env.GRAPH_KV.get<GraphResponse>('graph', 'json');
  if (!data) {
    return c.json(
      { detail: 'graph.json이 없습니다. KV에 업로드하세요: wrangler kv key put --namespace-id=<ID> graph < graph.json' },
      503,
    );
  }
  return c.json(data);
});
