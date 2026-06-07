"""
ChoCo (Chord Corpus) 데이터셋 다운로드 및 변환.

Zenodo에서 ~2GB ZIP을 내려받아 JAMS 파일을 파싱한 후
data/raw/{id}/salami_chords.txt + metadata.json 포맷으로 저장.
이후 파이프라인 02~05는 무변경.

출처:  https://zenodo.org/records/7193888
곡 수: 20,000+ (18개 소스: jazz, pop, rock, classical 등)
라이선스: CC-BY-NC-SA 4.0

실행:
  python pipeline/01_download.py
"""

import glob
import json
import os
import re
import sys
import zipfile
from collections import Counter

ZENODO_URLS = [
    "https://zenodo.org/api/records/7193888/files/smashub/choco-data-v0.1.0.zip/content",
    "https://zenodo.org/records/7193888/files/smashub%2Fchoco-data-v0.1.0.zip",
]

BASE_DIR  = os.path.dirname(__file__)
DATA_DIR  = os.path.join(BASE_DIR, "..", "data")
RAW_DIR   = os.path.join(DATA_DIR, "raw")
CHOCO_DIR = os.path.join(DATA_DIR, "choco_raw")
ZIP_PATH  = os.path.join(DATA_DIR, "choco.zip")

ROOT_TO_SEMITONE = {
    "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3,
    "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8,
    "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11,
}


# ── 키 추론 ───────────────────────────────────────────────────────────

def infer_tonic_from_labels(labels: list) -> str:
    roots = []
    for label in labels:
        if label in ("N", "X", ""):
            continue
        m = re.match(r"^([A-G][b#]?)", label)
        if m:
            roots.append(m.group(1))
    return Counter(roots).most_common(1)[0][0] if roots else "C"


def infer_mode_from_labels(labels: list) -> str:
    valid = [l for l in labels if l not in ("N", "X", "")]
    if not valid:
        return "major"
    minor_count = sum(1 for l in valid if ":min" in l)
    return "minor" if minor_count / len(valid) > 0.4 else "major"


def strip_harte_extensions(chord_str: str) -> str:
    """'C:maj(9)' → 'C:maj',  'G:7(b9,13)' → 'G:7'"""
    return re.sub(r"\([^)]*\)", "", chord_str).strip()


# ── 다운로드 ──────────────────────────────────────────────────────────

def download_choco() -> bool:
    if os.path.exists(ZIP_PATH) and os.path.getsize(ZIP_PATH) > 10_000_000:
        size_mb = os.path.getsize(ZIP_PATH) // 1024 // 1024
        print(f"ZIP 이미 존재: {ZIP_PATH} ({size_mb}MB) — 건너뜀")
        return True

    import requests

    for url in ZENODO_URLS:
        print(f"다운로드 시도: {url}")
        try:
            resp = requests.get(url, stream=True, timeout=120)
            if resp.status_code != 200:
                print(f"  HTTP {resp.status_code} — 다음 URL 시도")
                continue

            total = int(resp.headers.get("content-length", 0))
            downloaded = 0
            os.makedirs(DATA_DIR, exist_ok=True)

            with open(ZIP_PATH, "wb") as f:
                for chunk in resp.iter_content(chunk_size=1024 * 1024):
                    if chunk:
                        f.write(chunk)
                        downloaded += len(chunk)
                        if total:
                            pct = downloaded / total * 100
                            print(f"\r  {downloaded // 1024 // 1024}MB / {total // 1024 // 1024}MB ({pct:.1f}%)", end="", flush=True)
            print()
            print(f"다운로드 완료: {ZIP_PATH}")
            return True
        except Exception as e:
            print(f"  오류: {e}")
            # 실패한 부분 파일 정리
            if os.path.exists(ZIP_PATH):
                os.remove(ZIP_PATH)

    print("ERROR: 모든 URL에서 다운로드 실패")
    print("수동 다운로드:")
    print("  1. https://zenodo.org/records/7193888 접속")
    print("  2. ZIP 파일 다운로드")
    print(f"  3. {ZIP_PATH} 에 저장 후 재실행")
    return False


def extract_choco() -> bool:
    if os.path.exists(CHOCO_DIR) and len(os.listdir(CHOCO_DIR)) > 0:
        print(f"이미 압축 해제됨: {CHOCO_DIR}")
        return True

    if not os.path.exists(ZIP_PATH):
        print("ZIP 파일 없음")
        return False

    print(f"압축 해제 중: {ZIP_PATH} → {CHOCO_DIR}")
    os.makedirs(CHOCO_DIR, exist_ok=True)
    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        zf.extractall(CHOCO_DIR)
    print("압축 해제 완료")
    return True


# ── JAMS 파싱 ─────────────────────────────────────────────────────────

def parse_jams_file(jams_path: str) -> dict | None:
    """JAMS 파일 → {title, artist, tonic, mode, chord_labels, source_name}"""
    try:
        import jams
    except ImportError:
        print("ERROR: jams 없음. pip install jams")
        sys.exit(1)

    try:
        jam = jams.load(jams_path, validate=False)
    except Exception:
        return None

    title  = str(getattr(jam.file_metadata, "title",  "") or "").strip()
    artist = str(getattr(jam.file_metadata, "artist", "") or "").strip()
    if not title:
        return None

    # 코드 어노테이션 — jam.search() 대신 직접 필터 (알 수 없는 namespace 오류 방지)
    chord_anns = [a for a in jam.annotations if a.namespace == "chord"]
    if not chord_anns:
        return None

    ann = max(chord_anns, key=lambda a: len(a.data))
    chord_labels = []
    # jams 버전에 따라 DataFrame 또는 SortedKeyList 반환
    try:
        rows_iter = ann.data.iterrows()
        for _, row in rows_iter:
            val = str(row.get("value", "") or "").strip()
            if not val or val in ("N", "X", ""):
                continue
            chord_labels.append(strip_harte_extensions(val))
    except AttributeError:
        # 새 버전 jams: SortedKeyList of Observation namedtuples
        for obs in ann.data:
            val = str(getattr(obs, "value", "") or "").strip()
            if not val or val in ("N", "X", ""):
                continue
            chord_labels.append(strip_harte_extensions(val))

    if not chord_labels:
        return None

    # 키 / 모드
    tonic, mode = None, "major"
    key_anns = [a for a in jam.annotations if a.namespace == "key_mode"]
    if key_anns:
        try:
            key_data = key_anns[0].data
            if len(key_data) > 0:
                # DataFrame 또는 SortedKeyList 처리
                try:
                    key_val = str(key_data.iloc[0].get("value", "") or "").strip()
                except AttributeError:
                    key_val = str(getattr(list(key_data)[0], "value", "") or "").strip()
                m = re.match(r"^([A-G][b#]?)[\s:](.*)", key_val)
                if m:
                    tonic = m.group(1)
                    mode = "minor" if "min" in m.group(2).lower() else "major"
        except Exception:
            pass

    if not tonic:
        tonic = infer_tonic_from_labels(chord_labels)
        mode  = infer_mode_from_labels(chord_labels)

    return {
        "title":        title,
        "artist":       artist,
        "tonic":        tonic,
        "mode":         mode,
        "chord_labels": chord_labels,
        "source_name":  os.path.basename(os.path.dirname(jams_path)),
    }


# ── 변환 ──────────────────────────────────────────────────────────────

def convert_choco_to_raw() -> int:
    """CHOCO_DIR의 모든 .jams → data/raw/{id}/ 형식으로 저장"""
    jams_files = glob.glob(os.path.join(CHOCO_DIR, "**", "*.jams"), recursive=True)
    if not jams_files:
        print(f"JAMS 파일 없음: {CHOCO_DIR}")
        return 0

    print(f"JAMS 파일 {len(jams_files):,}개 발견")
    os.makedirs(RAW_DIR, exist_ok=True)

    # 중복 방지: (title, artist) 소문자 세트
    existing: set[tuple[str, str]] = set()
    for song_id in os.listdir(RAW_DIR):
        meta_path = os.path.join(RAW_DIR, song_id, "metadata.json")
        if os.path.exists(meta_path):
            try:
                with open(meta_path, encoding="utf-8") as f:
                    m = json.load(f)
                existing.add((m.get("title", "").lower(), m.get("artist", "").lower()))
            except Exception:
                pass

    source_counters: dict[str, int] = {}
    processed = skipped_dup = skipped_err = 0

    for i, jams_path in enumerate(jams_files):
        if (i + 1) % 1000 == 0:
            print(f"  {i+1:,}/{len(jams_files):,} 처리 중... ({processed:,}곡 완료)")

        result = parse_jams_file(jams_path)
        if not result:
            skipped_err += 1
            continue

        key = (result["title"].lower(), result["artist"].lower())
        if key in existing:
            skipped_dup += 1
            continue
        existing.add(key)

        src = re.sub(r"[^a-z0-9]", "_", result["source_name"].lower())[:20]
        idx = source_counters.get(src, 0)
        source_counters[src] = idx + 1
        song_id = f"{src}_{idx:05d}"

        song_dir = os.path.join(RAW_DIR, song_id)
        os.makedirs(song_dir, exist_ok=True)

        # salami_chords.txt
        with open(os.path.join(song_dir, "salami_chords.txt"), "w", encoding="utf-8") as f:
            f.write(f"# title: {result['title']}\n")
            f.write(f"# artist: {result['artist']}\n")
            f.write(f"# key: {result['tonic']}:{result['mode']}\n")
            f.write(f"# tonic: {result['tonic']}\n\n")
            for j, label in enumerate(result["chord_labels"]):
                f.write(f"{float(j * 4):.3f}\t{label}\n")

        # metadata.json
        with open(os.path.join(song_dir, "metadata.json"), "w", encoding="utf-8") as f:
            json.dump({
                "title":  result["title"],
                "artist": result["artist"],
                "key":    result["tonic"],
                "mode":   result["mode"],
                "source": "choco",
            }, f, ensure_ascii=False, indent=2)

        processed += 1

    print(f"\nChoCo 변환 완료: {processed:,}곡, 중복 {skipped_dup:,}개 건너뜀, 오류 {skipped_err:,}개")
    return processed


# ── 메인 ──────────────────────────────────────────────────────────────

def run():
    try:
        import jams  # noqa: F401
    except ImportError:
        print("jams 미설치. 설치 중...")
        import subprocess
        subprocess.run([sys.executable, "-m", "pip", "install", "jams", "-q"], check=True)
        print("jams 설치 완료")

    if not download_choco():
        sys.exit(1)

    extract_choco()
    convert_choco_to_raw()


if __name__ == "__main__":
    run()
