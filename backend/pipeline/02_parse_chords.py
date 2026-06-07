"""
McGill Billboard salami_chords.txt 파싱 스크립트.

실제 McGill 포맷 처리:
  - "C:maj/5" → 인버전 제거 → "C:maj"
  - "| C:maj | G:maj |" → 파이프 구분 → 개별 코드
  - "N", "X" → 건너뜀
  - hdim7, dim7 등 확장 quality 지원

입력:  data/raw/{id}/salami_chords.txt  +  metadata.json
출력:  data/processed/parsed_songs.json
"""

import json
import os
import re

RAW_DIR = os.path.join(os.path.dirname(__file__), "..", "data", "raw")
OUT_FILE = os.path.join(os.path.dirname(__file__), "..", "data", "processed", "parsed_songs.json")

ROOT_TO_SEMITONE = {
    "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3,
    "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8,
    "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11,
}

CHORD_RE = re.compile(r"^([A-G][b#]?)[:](.+)")


def parse_salami(filepath: str) -> dict:
    title, artist, key_str, mode = "", "", "C", "major"
    raw_chord_tokens = []

    with open(filepath, encoding="utf-8", errors="ignore") as f:
        lines = f.readlines()

    for line in lines:
        line = line.strip()
        if not line:
            continue

        if line.startswith("# title:"):
            title = line.split(":", 1)[1].strip()
        elif line.startswith("# artist:"):
            artist = line.split(":", 1)[1].strip()
        elif line.startswith("# key:"):
            raw = line.split(":", 1)[1].strip()
            parts = raw.split(":")
            key_str = parts[0].strip()
            if len(parts) > 1:
                mode = "minor" if "min" in parts[1].lower() else "major"
        elif line.startswith("# tonic:"):
            t = line.split(":", 1)[1].strip()
            if t in ROOT_TO_SEMITONE:
                key_str = t
        elif line.startswith("#") or line.startswith("%"):
            continue
        else:
            # 타임스탬프 라인: "9.961\tC:maj" 또는 "0.464\t| Bb:maj | F:maj/5 |"
            parts = line.split("\t", 1)
            if len(parts) < 2:
                continue
            chord_field = parts[1].strip()

            # 파이프 구분 포맷: "| C:maj | G:maj |" → 각 토큰 추출
            if "|" in chord_field:
                tokens = [t.strip() for t in chord_field.split("|") if t.strip()]
            else:
                tokens = chord_field.split()

            for token in tokens:
                # "x2", "x3", "%", "->" 등 지시어 건너뜀
                if re.match(r"^(x\d+|%.*|->|&pause)$", token, re.IGNORECASE):
                    continue
                # 반복 지시어 "%6/4" 등
                if token.startswith("%"):
                    continue
                raw_chord_tokens.append(token)

    # 연속 중복 제거
    deduped = []
    for c in raw_chord_tokens:
        if not deduped or deduped[-1] != c:
            deduped.append(c)

    return {
        "title": title,
        "artist": artist,
        "key": key_str,
        "mode": mode,
        "chords": deduped,
    }


def parse_chord_str(chord_str: str):
    """
    'C:maj' → ('C', 'maj')
    'C:maj/5' → ('C', 'maj')    (인버전 제거)
    'Am' → ('A', 'min')
    'C' → ('C', 'maj')
    """
    if chord_str in ("N", "X", ""):
        return None, None

    # 인버전 제거: "C:maj/5" → "C:maj"
    chord_str = chord_str.split("/")[0].strip()

    m = CHORD_RE.match(chord_str)
    if m:
        root = m.group(1)
        quality = m.group(2).lower().strip()
    else:
        # "Am", "Cmaj7" 형태
        root_match = re.match(r"^([A-G][b#]?)(.*)", chord_str)
        if root_match:
            root = root_match.group(1)
            quality = root_match.group(2).lower().strip() or "maj"
        else:
            return None, None

    return root, quality


def normalize_quality(raw: str) -> str:
    """다양한 코드 quality 표기를 통일된 문자열로 변환"""
    q = raw.lower().strip()
    # 기본
    if q in ("maj", "major", ""):
        return "maj"
    if q in ("min", "minor", "m"):
        return "min"
    # 7th
    if q in ("7", "dom7", "dominant7"):
        return "7"
    if q in ("maj7", "major7", "m7"):
        return "maj7"
    if q in ("min7", "minor7", "mi7"):
        return "min7"
    # 특수
    if q in ("hdim7", "hdim", "m7b5", "min7b5"):
        return "hdim7"
    if q in ("dim7", "o7"):
        return "dim7"
    if q in ("dim", "diminished", "o"):
        return "dim"
    if q in ("aug", "augmented", "+"):
        return "aug"
    if q in ("sus2",):
        return "sus2"
    if q in ("sus4", "sus"):
        return "sus4"
    if q in ("9", "dom9"):
        return "9"
    if q in ("maj9",):
        return "maj9"
    if q in ("min9",):
        return "min9"
    # 미지원 quality → 첫 4글자 (예: "maj6" → "maj6")
    return q[:5] if len(q) > 5 else q


def run():
    os.makedirs(os.path.dirname(OUT_FILE), exist_ok=True)
    songs = []

    song_dirs = sorted(os.listdir(RAW_DIR))
    for song_id in song_dirs:
        chord_file = os.path.join(RAW_DIR, song_id, "salami_chords.txt")
        meta_file = os.path.join(RAW_DIR, song_id, "metadata.json")
        if not os.path.exists(chord_file):
            continue

        parsed = parse_salami(chord_file)

        # metadata.json 우선 적용
        source = "mcgill"
        if os.path.exists(meta_file):
            with open(meta_file, encoding="utf-8") as f:
                meta = json.load(f)
            parsed["title"] = meta.get("title", parsed["title"])
            parsed["artist"] = meta.get("artist", parsed["artist"])
            parsed["key"] = meta.get("key", parsed["key"])
            parsed["mode"] = meta.get("mode", parsed["mode"])
            source = meta.get("source", "mcgill")

        if not parsed["chords"]:
            continue

        # 각 코드를 (root, quality) 딕셔너리로 변환
        parsed_chords = []
        for c in parsed["chords"]:
            root, quality = parse_chord_str(c)
            if root and root in ROOT_TO_SEMITONE:
                parsed_chords.append({
                    "root": root,
                    "quality": normalize_quality(quality or "maj"),
                })

        if not parsed_chords:
            continue

        songs.append({
            "id": song_id,
            "title": parsed["title"],
            "artist": parsed["artist"],
            "key": parsed["key"],
            "mode": parsed["mode"],
            "chords": parsed_chords,
            "source": source,
        })

    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(songs, f, ensure_ascii=False, indent=2)

    print(f"파싱 완료: {len(songs)}곡 → {OUT_FILE}")


if __name__ == "__main__":
    run()
