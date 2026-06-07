import type { ChordItem } from "../types";

const QUALITY_LABEL: Record<string, string> = {
  maj: "", min: "m", "7": "⁷", maj7: "△⁷", min7: "m⁷",
  dim: "°", aug: "+", sus2: "sus²", sus4: "sus⁴",
};

const QUALITY_BG: Record<string, string> = {
  maj:  "bg-blue-50  text-blue-700  ring-1 ring-blue-200",
  min:  "bg-red-50   text-red-700   ring-1 ring-red-200",
  "7":  "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  maj7: "bg-purple-50 text-purple-700 ring-1 ring-purple-200",
  min7: "bg-pink-50  text-pink-700  ring-1 ring-pink-200",
  dim:  "bg-gray-100 text-gray-600  ring-1 ring-gray-200",
  aug:  "bg-green-50 text-green-700 ring-1 ring-green-200",
  sus2: "bg-sky-50   text-sky-700   ring-1 ring-sky-200",
  sus4: "bg-teal-50  text-teal-700  ring-1 ring-teal-200",
};

interface Props {
  chords: ChordItem[];
}

export default function ChordPills({ chords }: Props) {
  if (!chords?.length)
    return <span className="text-subtle text-sm">—</span>;

  return (
    <div className="flex flex-wrap gap-1">
      {chords.map((c, i) => {
        const bg = QUALITY_BG[c.quality] ?? "bg-gray-100 text-gray-600 ring-1 ring-gray-200";
        const label = c.root + (QUALITY_LABEL[c.quality] ?? c.quality);
        // 안정적 key: root+quality+index 조합
        return (
          <span key={`${c.root}-${c.quality}-${i}`} className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-mono font-medium ${bg}`}>
            {label}
          </span>
        );
      })}
    </div>
  );
}
