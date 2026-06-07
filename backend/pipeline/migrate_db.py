"""
기존 songs.db에 새 컬럼/테이블 추가 (파이프라인 전체 재실행 없이 적용).

추가 내용:
  - songs.source TEXT DEFAULT 'mcgill'
  - ai_cache 테이블 (없을 때만 생성)
"""

import os
import sqlite3

DB_FILE = os.path.join(os.path.dirname(__file__), "..", "data", "processed", "songs.db")


def run():
    if not os.path.exists(DB_FILE):
        print(f"DB 없음: {DB_FILE}")
        print("파이프라인을 먼저 실행하세요: python pipeline/run_all.py")
        return

    conn = sqlite3.connect(DB_FILE)

    # songs 테이블에 source 컬럼 추가
    cols = [r[1] for r in conn.execute("PRAGMA table_info(songs)")]
    if "source" not in cols:
        conn.execute("ALTER TABLE songs ADD COLUMN source TEXT DEFAULT 'mcgill'")
        print("songs.source 컬럼 추가 완료")
    else:
        print("songs.source 컬럼 이미 존재")

    # ai_cache 테이블 생성
    conn.execute("""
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
    print("ai_cache 테이블 준비 완료")

    conn.commit()
    conn.close()
    print(f"마이그레이션 완료 → {DB_FILE}")


if __name__ == "__main__":
    run()
