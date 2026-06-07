export interface SongSummary {
  id: string;
  title: string;
  artist: string;
  key: string;
  mode: string;
  community_id: number;
  centrality: number;
  degree: number;
  source?: "mcgill" | "choco" | "ai";
}

export interface ChordItem {
  root: string;
  quality: string;
}

export interface SongDetail extends SongSummary {
  normalized_chords: string[];
  raw_chords: ChordItem[];
}

export interface SimilarSong {
  song: SongSummary;
  similarity: number;
  shared_bigrams: string[];
  is_bridge: boolean;
}

export interface AiAnalysisResult {
  title: string;
  artist: string;
  key: string;
  mode: string;
  raw_chords: ChordItem[];
  normalized_chords: string[];
  similar_songs: SimilarSong[];
  model_used: string;
  cached: boolean;
  source: "ai";
}

export interface GraphNode {
  id: string;
  title: string;
  artist: string;
  community: number;
  centrality: number;
  degree: number;
  // runtime fields added by force-graph
  x?: number;
  y?: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  weight: number;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  stats: {
    num_songs: number;
    num_edges: number;
    num_communities: number;
  };
}
