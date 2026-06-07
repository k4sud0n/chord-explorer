"""
NetworkX 그래프 구축 + Louvain 커뮤니티 탐지 + Betweenness Centrality.

입력:  data/processed/normalized_songs.json
       data/processed/similarity_edges.json
출력:  data/processed/songs.db  (SQLite: songs, edges 테이블)
       data/processed/graph.json (프론트엔드 시각화용)
"""

import json
import os
import sqlite3

import networkx as nx

NORM_FILE  = os.path.join(os.path.dirname(__file__), "..", "data", "processed", "normalized_songs.json")
EDGES_FILE = os.path.join(os.path.dirname(__file__), "..", "data", "processed", "similarity_edges.json")
DB_FILE    = os.path.join(os.path.dirname(__file__), "..", "data", "processed", "songs.db")
GRAPH_FILE = os.path.join(os.path.dirname(__file__), "..", "data", "processed", "graph.json")

# 그래프 시각화에 포함할 최대 엣지 수 (890곡 기준으로 충분히 크게)
MAX_EDGES = 3000


def build_nx_graph(songs, edges):
    G = nx.Graph()
    for song in songs:
        G.add_node(song["id"], title=song["title"], artist=song["artist"])
    for edge in edges:
        G.add_edge(edge["source"], edge["target"], weight=edge["weight"])
    return G


# 그래프 분석(Louvain/Centrality)에 사용할 최대 엣지 수
# 7.6M 전체 로드 시 메모리/시간 폭발 → 상위 가중치만 사용
GRAPH_MAX_EDGES = 200_000


def run():
    with open(NORM_FILE, encoding="utf-8") as f:
        songs = json.load(f)
    with open(EDGES_FILE, encoding="utf-8") as f:
        edges = json.load(f)

    total_edges = len(edges)
    print(f"곡 수: {len(songs)}, 전체 엣지: {total_edges:,}")

    # 그래프 분석용은 상위 엣지만 사용 (이미 weight 내림차순 정렬)
    graph_edges = edges[:GRAPH_MAX_EDGES]
    if total_edges > GRAPH_MAX_EDGES:
        print(f"  → 그래프 분석용 엣지: 상위 {GRAPH_MAX_EDGES:,}개 사용 (전체 {total_edges:,}개 중)")

    G = build_nx_graph(songs, graph_edges)

    # Louvain 커뮤니티 탐지 (NetworkX 내장)
    print("Louvain 커뮤니티 탐지 중...")
    communities = nx.community.louvain_communities(G, weight="weight", seed=42)
    community_map = {}
    for comm_id, community in enumerate(communities):
        for node in community:
            community_map[node] = comm_id
    print(f"  → {len(communities)}개 커뮤니티 발견")

    # Betweenness Centrality — 대규모 그래프에서는 샘플 기반 근사 사용
    n_nodes = G.number_of_nodes()
    print(f"Betweenness Centrality 계산 중... (노드 {n_nodes:,}개)")
    if n_nodes > 5000:
        # k=500 샘플로 근사 (O(k×E) — 수십 초 내 완료)
        k = min(500, n_nodes)
        print(f"  → 근사 모드 (k={k} 샘플, 빠른 계산)")
        centrality = nx.betweenness_centrality(G, k=k, weight="weight", normalized=True, seed=42)
    else:
        centrality = nx.betweenness_centrality(G, weight="weight", normalized=True)

    # 고립 노드 처리
    for song in songs:
        if song["id"] not in community_map:
            community_map[song["id"]] = -1
        if song["id"] not in centrality:
            centrality[song["id"]] = 0.0

    # ── SQLite 저장 ───────────────────────────────────────────────────

    # ai_cache 보존: 기존 DB에서 ai_cache 행 백업 후 재삽입
    ai_cache_rows = []
    if os.path.exists(DB_FILE):
        try:
            old_conn = sqlite3.connect(DB_FILE)
            old_conn.row_factory = sqlite3.Row
            ai_cache_rows = old_conn.execute("SELECT * FROM ai_cache").fetchall()
            old_conn.close()
        except Exception:
            pass
        os.remove(DB_FILE)

    conn = sqlite3.connect(DB_FILE)
    cur = conn.cursor()

    cur.execute("""
        CREATE TABLE songs (
            id                TEXT PRIMARY KEY,
            title             TEXT,
            artist            TEXT,
            key               TEXT,
            mode              TEXT,
            normalized_chords TEXT,
            raw_chords        TEXT,
            community_id      INTEGER,
            centrality        REAL,
            degree            INTEGER,
            source            TEXT DEFAULT 'mcgill'
        )
    """)

    cur.execute("""
        CREATE TABLE edges (
            source        TEXT,
            target        TEXT,
            weight        REAL,
            shared_bigrams TEXT
        )
    """)

    cur.execute("CREATE INDEX idx_songs_title      ON songs(title)")
    cur.execute("CREATE INDEX idx_songs_artist     ON songs(artist)")
    cur.execute("CREATE INDEX idx_songs_centrality ON songs(centrality DESC)")
    cur.execute("CREATE INDEX idx_edges_source     ON edges(source)")
    cur.execute("CREATE INDEX idx_edges_target     ON edges(target)")

    # ai_cache: 파이프라인 재실행 시에도 유지 (IF NOT EXISTS)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS ai_cache (
            cache_key         TEXT PRIMARY KEY,
            title             TEXT,
            artist            TEXT,
            raw_chords        TEXT,
            normalized_chords TEXT,
            key               TEXT,
            mode              TEXT,
            model_used        TEXT,
            created_at        TEXT,
            saved_to_songs    INTEGER DEFAULT 0
        )
    """)

    for song in songs:
        sid = song["id"]
        cur.execute("""
            INSERT INTO songs VALUES (?,?,?,?,?,?,?,?,?,?,?)
        """, (
            sid,
            song["title"],
            song["artist"],
            song.get("key", ""),
            song.get("mode", ""),
            json.dumps(song.get("normalized_chords", []), ensure_ascii=False),
            json.dumps(song.get("chords", []), ensure_ascii=False),
            community_map.get(sid, -1),
            round(centrality.get(sid, 0.0), 6),
            G.degree(sid) if sid in G else 0,
            str(song.get("source", "mcgill")),
        ))

    for edge in edges:
        cur.execute("""
            INSERT INTO edges VALUES (?,?,?,?)
        """, (
            edge["source"],
            edge["target"],
            edge["weight"],
            json.dumps(edge.get("shared_bigrams", []), ensure_ascii=False),
        ))

    # ai_cache 복원
    if ai_cache_rows:
        for row in ai_cache_rows:
            cur.execute(
                """INSERT OR IGNORE INTO ai_cache
                   (cache_key, title, artist, raw_chords, normalized_chords,
                    key, mode, model_used, created_at, saved_to_songs)
                   VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (row["cache_key"], row["title"], row["artist"],
                 row["raw_chords"], row["normalized_chords"],
                 row["key"], row["mode"], row["model_used"],
                 row["created_at"], row["saved_to_songs"]),
            )
        print(f"  ai_cache 복원: {len(ai_cache_rows)}행")

    conn.commit()
    conn.close()
    print(f"SQLite 저장 완료 → {DB_FILE}")

    # ── graph.json (시각화용) ─────────────────────────────────────────

    top_edges = edges[:MAX_EDGES]
    used_ids = {e["source"] for e in top_edges} | {e["target"] for e in top_edges}
    # 고립 노드도 포함
    for song in songs:
        used_ids.add(song["id"])

    song_map = {s["id"]: s for s in songs}

    nodes = []
    for sid in used_ids:
        if sid not in song_map:
            continue
        s = song_map[sid]
        nodes.append({
            "id": sid,
            "title": s["title"],
            "artist": s["artist"],
            "community": community_map.get(sid, -1),
            "centrality": round(centrality.get(sid, 0.0), 6),
            "degree": G.degree(sid) if sid in G else 0,
        })

    graph_data = {
        "nodes": nodes,
        "edges": [
            {"source": e["source"], "target": e["target"], "weight": e["weight"]}
            for e in top_edges
        ],
        "stats": {
            "num_songs": len(songs),
            "num_edges": len(edges),
            "num_communities": len(communities),
        },
    }

    with open(GRAPH_FILE, "w", encoding="utf-8") as f:
        json.dump(graph_data, f, ensure_ascii=False, indent=2)

    print(f"graph.json 저장 완료 → {GRAPH_FILE}")
    bridge_count = sum(1 for v in centrality.values() if v > 0)
    print(f"\n완료! 커뮤니티: {len(communities)}개 · Bridge 후보(centrality>0): {bridge_count}곡")


if __name__ == "__main__":
    run()
