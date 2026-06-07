import { useNavigate } from "react-router-dom";
import type { SimilarSong, SongSummary } from "../types";

const COMM_COLORS = [
  "#3b82f6", "#8b5cf6", "#10b981", "#f59e0b",
  "#ef4444", "#06b6d4", "#ec4899", "#84cc16",
];

function commColor(id: number) {
  return COMM_COLORS[Math.max(0, id) % COMM_COLORS.length];
}

export function SongCard({ song }: { song: SongSummary }) {
  const navigate = useNavigate();
  const color = commColor(song.community_id);

  return (
    <button
      className="w-full text-left card-flat hover:bg-surface transition-colors group flex items-center gap-3"
      onClick={() => navigate(`/song/${song.id}`)}
    >
      <span
        className="w-2 h-2 rounded-full flex-shrink-0"
        style={{ backgroundColor: color }}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <p className="text-sm font-medium text-[#1d1d1f] truncate group-hover:text-accent transition-colors">
            {song.title}
          </p>
          {song.source === "ai" && (
            <span className="text-2xs px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-600 font-medium">AI</span>
          )}
        </div>
        <p className="text-xs text-muted truncate">{song.artist}</p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <p className="text-xs font-mono text-muted">{song.key}</p>
        <svg
          className="w-3.5 h-3.5 text-subtle opacity-0 group-hover:opacity-100 transition-opacity"
          fill="none" stroke="currentColor" viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </div>
    </button>
  );
}

export function SimilarSongRow({ r }: { r: SimilarSong }) {
  const navigate = useNavigate();
  const color = commColor(r.song.community_id);
  const pct = Math.round(r.similarity * 100);

  return (
    <button
      className="w-full text-left flex items-center gap-3 px-4 py-3 hover:bg-surface rounded-xl transition-colors group"
      onClick={() => navigate(`/song/${r.song.id}`)}
    >
      <span
        className="w-1.5 h-1.5 rounded-full flex-shrink-0"
        style={{ backgroundColor: color }}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <p className="text-sm font-medium text-[#1d1d1f] group-hover:text-accent transition-colors truncate">
            {r.song.title}
          </p>
          {r.is_bridge && (
            <span className="text-2xs font-medium text-bridge bg-bridge/10 rounded-full px-1.5 py-0.5 flex-shrink-0">
              bridge
            </span>
          )}
          {r.song.source === "ai" && (
            <span className="text-2xs px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-600 font-medium flex-shrink-0">AI</span>
          )}

        </div>
        <p className="text-xs text-muted truncate">{r.song.artist}</p>
        {r.shared_bigrams.length > 0 && (
          <p className="text-2xs text-subtle mt-0.5">공통 진행 {r.shared_bigrams.length}개</p>
        )}
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <div className="text-right">
          <p className={`text-sm font-semibold tabular-nums ${r.is_bridge ? "text-bridge" : "text-accent"}`}>
            {pct}%
          </p>
          <p className="text-2xs text-subtle">유사도</p>
        </div>
        <svg
          className="w-3.5 h-3.5 text-subtle opacity-0 group-hover:opacity-100 transition-opacity"
          fill="none" stroke="currentColor" viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </div>
    </button>
  );
}
