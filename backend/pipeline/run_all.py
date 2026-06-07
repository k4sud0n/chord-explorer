"""
ChoCo 기반 파이프라인 전체 실행

예상 소요 시간:
  01_download.py     ~ 10-20분  (Zenodo ChoCo ~2GB 다운로드 + JAMS 파싱)
  02_parse_chords.py ~ 2-3분
  03_normalize.py    ~ 30초
  04_similarity.py   ~ 10-20분  (역색인, ~20K 곡)
  05_build_graph.py  ~ 2-5분    (Louvain + Betweenness Centrality)
"""

import subprocess
import sys
import os
import time

scripts = [
    "01_download.py",
    "02_parse_chords.py",
    "03_normalize.py",
    "04_similarity.py",
    "05_build_graph.py",
]

base = os.path.dirname(__file__)
total_start = time.time()

for script in scripts:
    path = os.path.join(base, script)
    print(f"\n{'='*55}")
    print(f"  {script}")
    print("=" * 55)
    t0 = time.time()
    subprocess.run([sys.executable, path], check=True)
    elapsed = time.time() - t0
    print(f"  → {elapsed:.1f}초")

total = time.time() - total_start
print(f"\n{'='*55}")
print(f"전체 파이프라인 완료 — {total:.1f}초")
print("=" * 55)
print("\n백엔드 실행:")
print("  uvicorn app.main:app --reload --port 8000")
print("\n프론트엔드 실행:")
print("  cd ../frontend && npm run dev")
