import { useState } from "react";

const ROOTS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const QUALITIES = [
  { v: "maj", l: "maj" }, { v: "min", l: "m" }, { v: "7", l: "7" },
  { v: "maj7", l: "△7" }, { v: "min7", l: "m7" },
];

interface Props {
  onSearch: (chords: string[], key: string, ngram: 2 | 3) => void;
  loading?: boolean;
}

// 코드 아이템: 안정적 key를 위한 id 포함
interface ChordEntry { id: string; label: string }
let _uid = 0;
const uid = () => String(++_uid);

export default function ChordInputPanel({ onSearch, loading }: Props) {
  const [chords, setChords] = useState<ChordEntry[]>([]);
  const [key, setKey] = useState("C");
  const [root, setRoot] = useState("C");
  const [quality, setQuality] = useState("maj");
  const [ngram, setNgram] = useState<2 | 3>(2);

  const add = () => {
    if (chords.length >= 16) return;
    const label = quality === "maj" ? root : `${root}${quality}`;
    setChords((p) => [...p, { id: uid(), label }]);
  };

  return (
    <div className="space-y-4">
      {/* Key row */}
      <div className="flex items-center gap-3">
        <span className="text-xs text-muted w-8 flex-shrink-0">Key</span>
        <div className="flex flex-wrap gap-1">
          {ROOTS.map((k) => (
            <button key={k}
              className={`text-xs px-2 py-0.5 rounded-md font-mono transition-colors ${
                key === k ? "bg-[#1d1d1f] text-white" : "text-muted hover:text-[#1d1d1f] hover:bg-[#f5f5f7]"
              }`}
              onClick={() => setKey(k)}
            >{k}</button>
          ))}
        </div>
      </div>

      {/* Builder row */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="flex gap-0.5 bg-[#f5f5f7] rounded-lg p-0.5 border border-line-light">
          {ROOTS.map((r) => (
            <button key={r}
              className={`text-xs px-2 py-1 rounded-md font-mono transition-colors ${
                root === r ? "bg-white text-[#1d1d1f] shadow-sm" : "text-muted hover:text-[#1d1d1f]"
              }`}
              onClick={() => setRoot(r)}
            >{r}</button>
          ))}
        </div>
        <div className="flex gap-0.5 bg-[#f5f5f7] rounded-lg p-0.5 border border-line-light">
          {QUALITIES.map((q) => (
            <button key={q.v}
              className={`text-xs px-2.5 py-1 rounded-md font-mono transition-colors ${
                quality === q.v ? "bg-white text-[#1d1d1f] shadow-sm" : "text-muted hover:text-[#1d1d1f]"
              }`}
              onClick={() => setQuality(q.v)}
            >{q.l}</button>
          ))}
        </div>
        <button className="btn-primary" onClick={add} disabled={chords.length >= 16}>
          + 추가
        </button>
      </div>

      {/* Chord sequence */}
      <div className="min-h-[2.5rem] flex flex-wrap gap-1.5 items-center">
        {chords.length === 0 ? (
          <span className="text-subtle text-xs">코드를 추가하세요</span>
        ) : (
          chords.map((c) => (
            <button key={c.id}
              className="inline-flex items-center gap-1 text-xs font-mono px-2.5 py-1 rounded-full bg-[#1d1d1f] text-white hover:bg-red-500 transition-colors"
              onClick={() => setChords(chords.filter((x) => x.id !== c.id))}
              title="클릭하여 제거"
            >
              {c.label} <span className="opacity-60 text-[10px]">×</span>
            </button>
          ))
        )}
      </div>

      {/* N-gram mode toggle */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted w-14 flex-shrink-0">n-gram</span>
        <div className="flex gap-0.5 bg-[#f5f5f7] rounded-lg p-0.5 border border-line-light">
          {([2, 3] as const).map((n) => (
            <button key={n}
              className={`text-xs px-3 py-1 rounded-md font-mono transition-colors ${
                ngram === n
                  ? "bg-white text-[#1d1d1f] shadow-sm"
                  : "text-muted hover:text-[#1d1d1f]"
              }`}
              onClick={() => setNgram(n)}
            >
              {n === 2 ? "bigram" : "trigram"}
            </button>
          ))}
        </div>
        <span className="text-xs text-subtle font-mono">
          {ngram === 2
            ? "연속 2코드 쌍"
            : "연속 3코드 트리플 (더 구체적)"}
        </span>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2">
        <button
          className="btn-primary disabled:opacity-40"
          onClick={() => onSearch(chords.map((c) => c.label), key, ngram)}
          disabled={chords.length < ngram || loading}
        >
          {loading ? "검색 중…" : `유사 곡 검색${chords.length < ngram ? ` (${ngram}개 이상 필요)` : ""}`}
        </button>
        {chords.length > 0 && (
          <button className="btn-ghost" onClick={() => setChords([])}>초기화</button>
        )}
      </div>
    </div>
  );
}
