import type { AiAnalysisResult } from "../types";
import ChordPills from "./ChordPills";
import { SimilarSongRow } from "./SongCard";

interface Props {
  result: AiAnalysisResult;
}

export default function AiResultCard({ result }: Props) {
  return (
    <div className="card mt-4 space-y-4">
      {/* 헤더 */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-base font-semibold text-[#1d1d1f]">{result.title}</p>
          {result.artist && (
            <p className="text-sm text-muted mt-0.5">{result.artist}</p>
          )}
        </div>
        <span className="text-2xs font-medium px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 border border-violet-200 flex-shrink-0">
          AI 분석
        </span>
      </div>

      {/* 키 */}
      <p className="text-xs font-mono text-muted">
        key · {result.key} {result.mode === "minor" ? "min" : "maj"}
      </p>

      {/* 코드 진행 */}
      {result.raw_chords.length > 0 && (
        <div>
          <p className="data-label mb-2">chord progression</p>
          <ChordPills chords={result.raw_chords} />
        </div>
      )}

      {/* 유사 곡 */}
      {result.similar_songs.length > 0 ? (
        <div>
          <p className="data-label mb-2">유사 곡 {result.similar_songs.length}개</p>
          <div className="divide-y divide-line-light -mx-1">
            {result.similar_songs.map((r) => (
              <SimilarSongRow key={r.song.id} r={r} />
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">유사 곡을 찾지 못했습니다</p>
      )}
    </div>
  );
}
