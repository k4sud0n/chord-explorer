import 'dotenv/config';
import { serve } from '@hono/node-server';
import { join } from 'path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from './app';
import { warmCache } from './ngrams';

const DB_PATH =
  process.env.DB_PATH ?? join(__dirname, '../../backend/data/processed/songs.db');
const GRAPH_PATH =
  process.env.GRAPH_PATH ?? join(__dirname, '../../backend/data/processed/graph.json');
const PORT = parseInt(process.env.PORT ?? '8000', 10);

const allowedOrigins = (
  process.env.ALLOWED_ORIGINS ??
  'http://localhost:5173,http://localhost:5174,http://localhost:3000'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA synchronous = NORMAL');

const app = createApp({
  db,
  graphPath: GRAPH_PATH,
  allowedOrigins,
  openrouterKey: process.env.OPENROUTER_API_KEY ?? '',
  openrouterModel:
    process.env.OPENROUTER_MODEL ?? 'nvidia/nemotron-3-super-120b-a12b:free',
});

try {
  warmCache(db);
  console.log('N-gram cache ready');
} catch {
  console.warn('DB not ready — cache skipped');
}

serve({ fetch: app.fetch, port: PORT }, () => {
  console.log(`Chord Explorer API running on :${PORT}`);
});
