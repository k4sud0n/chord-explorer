#!/usr/bin/env python3
"""
songs.db 의 normalized_chords 에서 bigram(n=2) / trigram(n=3) 을 추출해
D1 용 SQL 파일(청크 분할)을 생성합니다.
"""
import sqlite3
import json
import os
import sys

DB_PATH   = os.path.join(os.path.dirname(__file__), '../../backend/data/processed/songs.db')
OUT_DIR   = os.path.join(os.path.dirname(__file__), '../data')
BATCH     = 800    # INSERT 당 row 수 (D1 100KB 제한 대비)
FILE_ROWS = 40_000 # 파일 당 row 수

os.makedirs(OUT_DIR, exist_ok=True)

def extract_ngrams(chords: list[str], n: int) -> set[str]:
    """슬라이딩 윈도우 n-gram 집합 (중복 제거)"""
    s: set[str] = set()
    for i in range(len(chords) - n + 1):
        s.add('→'.join(chords[i:i+n]))
    return s

print(f"Reading {DB_PATH} …")
db = sqlite3.connect(DB_PATH)
cur = db.cursor()

rows_buf: list[tuple[str, str, int]] = []
file_idx = 1
total_rows = 0

def flush_to_file(buf: list, idx: int) -> None:
    path = os.path.join(OUT_DIR, f'ngrams_{idx:03d}.sql')
    with open(path, 'w', encoding='utf-8') as f:
        for start in range(0, len(buf), BATCH):
            chunk = buf[start:start + BATCH]
            vals = ',\n  '.join(
                f"('{esc(r[0])}','{esc(r[1])}',{r[2]})"
                for r in chunk
            )
            f.write(f"INSERT OR IGNORE INTO song_ngrams(song_id,ngram,n) VALUES\n  {vals};\n")
    print(f"  wrote {path}  ({len(buf):,} rows)")

def esc(s: str) -> str:
    return s.replace("'", "''")

songs_cur = cur.execute(
    "SELECT id, normalized_chords FROM songs WHERE normalized_chords IS NOT NULL AND normalized_chords != '[]'"
)

for song_id, nc_json in songs_cur:
    try:
        chords = json.loads(nc_json)
    except Exception:
        continue
    chords = chords[:50]  # 50 코드 이상은 트림
    if len(chords) < 2:
        continue

    for ng in extract_ngrams(chords, 2):
        rows_buf.append((song_id, ng, 2))
    if len(chords) >= 3:
        for ng in extract_ngrams(chords, 3):
            rows_buf.append((song_id, ng, 3))

    if len(rows_buf) >= FILE_ROWS:
        flush_to_file(rows_buf, file_idx)
        total_rows += len(rows_buf)
        rows_buf = []
        file_idx += 1

if rows_buf:
    flush_to_file(rows_buf, file_idx)
    total_rows += len(rows_buf)

db.close()
print(f"\nDone. {total_rows:,} total rows → {file_idx} file(s) in {OUT_DIR}/")
