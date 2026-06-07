"""
N-gram Jaccard 유사도 계산 — 역색인(Inverted Index) 방식.

기존 O(n²) 전수 비교 대신:
  1. bigram → [song_id, ...] 역색인 구축
  2. 공통 bigram이 있는 쌍만 후보로 추출
  3. 후보에만 Jaccard 계산

20K곡 기준: 200M 쌍 → ~15M 쌍으로 감소, ~15분 내 완료.

입력:  data/processed/normalized_songs.json
출력:  data/processed/similarity_edges.json
"""

import json
import os
import sys
from collections import defaultdict

IN_FILE  = os.path.join(os.path.dirname(__file__), "..", "data", "processed", "normalized_songs.json")
OUT_FILE = os.path.join(os.path.dirname(__file__), "..", "data", "processed", "similarity_edges.json")

THRESHOLD       = 0.05   # Jaccard 최소값
NGRAM           = 2      # 기본 n-gram 크기
MAX_PER_BIGRAM  = 500    # 빈출 bigram당 최대 song 수 (I→V 같은 초빈출 패턴의 O(n²) 방지)


def extract_ngrams(progression: list, n: int = 2) -> set:
    if len(progression) < n:
        return set()
    return set(zip(*[progression[i:] for i in range(n)]))


def extract_bigrams(progression: list) -> set:
    return extract_ngrams(progression, n=2)


def jaccard(s1: set, s2: set) -> float:
    union = s1 | s2
    return len(s1 & s2) / len(union) if union else 0.0


def ngram_to_str(ng: tuple) -> str:
    return "→".join(ng)


def build_inverted_index(songs: list, n: int = 2) -> dict:
    """bigram/trigram → [song_id, ...] 역색인 구축"""
    index = defaultdict(list)
    for song in songs:
        ng_set = extract_ngrams(song["normalized_chords"], n=n)
        for ng in ng_set:
            index[ng].append(song["id"])
    return index


def find_candidate_pairs(
    index: dict,
    max_per_bigram: int = MAX_PER_BIGRAM,
) -> dict:
    """
    역색인을 순회해 (id_a, id_b) → 공통 bigram 수 딕셔너리 반환.
    빈출 bigram(MAX_PER_BIGRAM 초과)은 패스.
    """
    pair_counts = defaultdict(int)
    for ng, song_ids in index.items():
        if len(song_ids) > max_per_bigram:
            continue  # 너무 흔한 진행 — 건너뜀
        for i in range(len(song_ids)):
            for j in range(i + 1, len(song_ids)):
                key = (song_ids[i], song_ids[j]) if song_ids[i] < song_ids[j] else (song_ids[j], song_ids[i])
                pair_counts[key] += 1
    return pair_counts


def run(n: int = NGRAM):
    with open(IN_FILE, encoding="utf-8") as f:
        songs = json.load(f)

    total = len(songs)
    print(f"곡 수: {total:,}, n-gram: {n}")

    # n-gram 사전 계산
    ngrams_map = {}
    for song in songs:
        ngrams_map[song["id"]] = extract_ngrams(song["normalized_chords"], n=n)

    print("역색인 구축 중...")
    index = build_inverted_index(songs, n=n)
    unique_ngrams = len(index)
    print(f"  고유 {n}-gram: {unique_ngrams:,}개")

    print("후보 쌍 추출 중...")
    pair_counts = find_candidate_pairs(index)
    print(f"  후보 쌍: {len(pair_counts):,}개 (전수 비교 대비 {len(pair_counts) / max(1, total*(total-1)//2) * 100:.1f}%)")

    print("Jaccard 계산 중...")
    edges = []
    for i, ((id_a, id_b), _) in enumerate(pair_counts.items()):
        score = jaccard(ngrams_map[id_a], ngrams_map[id_b])
        if score >= THRESHOLD:
            shared = list(ngrams_map[id_a] & ngrams_map[id_b])
            edges.append({
                "source": id_a,
                "target": id_b,
                "weight": round(score, 4),
                "shared_bigrams": [ngram_to_str(ng) for ng in shared],
            })

        if (i + 1) % 100_000 == 0:
            pct = (i + 1) / len(pair_counts) * 100
            print(f"  {i+1:,}/{len(pair_counts):,} ({pct:.1f}%) — 엣지 {len(edges):,}개...")

    edges.sort(key=lambda e: e["weight"], reverse=True)

    # 원자적 쓰기 — 중간에 프로세스가 죽어도 기존 파일 보존
    tmp = OUT_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(edges, f, ensure_ascii=False, indent=2)
    os.replace(tmp, OUT_FILE)

    print(f"엣지 {len(edges):,}개 → {OUT_FILE}")


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else NGRAM
    n = max(2, min(3, n))
    run(n=n)
