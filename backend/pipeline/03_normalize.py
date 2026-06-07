"""
키 정규화 스크립트.

각 코드를 으뜸음(key)으로부터의 반음 간격(0~11)으로 변환.
예: key=C 일 때 Am → "9:min", G → "7:maj"
    key=G 일 때 Am → "2:min", G → "0:maj"  (같은 구조)

입력:  data/processed/parsed_songs.json
출력:  data/processed/normalized_songs.json
"""

import json
import os

IN_FILE = os.path.join(os.path.dirname(__file__), "..", "data", "processed", "parsed_songs.json")
OUT_FILE = os.path.join(os.path.dirname(__file__), "..", "data", "processed", "normalized_songs.json")

ROOT_TO_SEMITONE = {
    "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3,
    "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8,
    "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11,
}


def normalize_progression(chords: list, key: str) -> list:
    """
    chords: [{"root": "C", "quality": "maj"}, ...]
    key: "C", "F#", "Bb" 등
    return: ["0:maj", "9:min", ...]  (조성 불변 인터벌 표기)
    """
    key_semitone = ROOT_TO_SEMITONE.get(key, 0)
    normalized = []
    for chord in chords:
        root = chord.get("root", "")
        quality = chord.get("quality", "maj")
        if root not in ROOT_TO_SEMITONE:
            continue
        interval = (ROOT_TO_SEMITONE[root] - key_semitone) % 12
        normalized.append(f"{interval}:{quality}")
    return normalized


def run():
    with open(IN_FILE) as f:
        songs = json.load(f)

    normalized = []
    for song in songs:
        prog = normalize_progression(song["chords"], song.get("key", "C"))
        if not prog:
            continue
        normalized.append({
            **song,
            "normalized_chords": prog,
        })

    with open(OUT_FILE, "w") as f:
        json.dump(normalized, f, ensure_ascii=False, indent=2)

    print(f"정규화 완료: {len(normalized)}곡 → {OUT_FILE}")


if __name__ == "__main__":
    run()
