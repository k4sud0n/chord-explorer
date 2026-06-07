import axios from "axios";
import type { AiAnalysisResult, GraphData, SimilarSong, SongDetail, SongSummary } from "../types";

const BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";
const api = axios.create({ baseURL: BASE });

export const searchSongs = (q: string, limit = 20, offset = 0): Promise<SongSummary[]> =>
  api.get("/songs", { params: { q, limit, offset } }).then((r) => r.data);

export const getSong = (id: string): Promise<SongDetail> =>
  api.get(`/songs/${id}`).then((r) => r.data);

export const getSimilar = (id: string, limit = 10): Promise<SimilarSong[]> =>
  api.get(`/songs/${id}/similar`, { params: { limit } }).then((r) => r.data);

export const getBridge = (id: string, limit = 5): Promise<SimilarSong[]> =>
  api.get(`/songs/${id}/bridge`, { params: { limit } }).then((r) => r.data);

export const analyzeProgression = (
  chords: string[],
  key: string,
  limit = 10,
  ngram: 2 | 3 = 2
): Promise<SimilarSong[]> =>
  api.post("/analyze", { chords, key, ngram }, { params: { limit } }).then((r) => r.data);

export const getGraph = (): Promise<GraphData> =>
  api.get("/graph").then((r) => r.data);

export const aiAnalyzeSong = (
  title: string,
  artist = "",
  saveToDb = false
): Promise<AiAnalysisResult> =>
  api.post("/ai/analyze", { title, artist, save_to_db: saveToDb }).then((r) => r.data);
