import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { getSong, getSimilar, getBridge } from "../api/client";
import type { SimilarSong, SongDetail } from "../types";
import ChordPills from "../components/ChordPills";
import { SimilarSongRow } from "../components/SongCard";
import Spinner from "../components/Spinner";
import EmptyState from "../components/EmptyState";

const INTERVAL: Record<string, string> = {
  "0": "I", "1": "♭II", "2": "II", "3": "♭III", "4": "III",
  "5": "IV", "6": "♭V", "7": "V", "8": "♭VI", "9": "VI",
  "10": "♭VII", "11": "VII",
};

type Tab = "similar" | "bridge";

export default function SongPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [song, setSong] = useState<SongDetail | null>(null);
  const [similar, setSimilar] = useState<SimilarSong[]>([]);
  const [bridge, setBridge] = useState<SimilarSong[]>([]);
  const [tab, setTab] = useState<Tab>("similar");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [showInterval, setShowInterval] = useState(false);

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setError(false);
    let cancelled = false;
    Promise.all([getSong(id), getSimilar(id, 10), getBridge(id, 5)])
      .then(([s, sim, bri]) => {
        if (cancelled) return;
        setSong(s); setSimilar(sim); setBridge(bri);
      })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => { return load(); }, [load]);

  if (loading) return (
    <div className="flex items-center justify-center py-32">
      <Spinner size="lg" />
    </div>
  );

  if (error) return (
    <div className="max-w-3xl mx-auto px-6 py-10">
      <EmptyState
        icon="⚠"
        title="곡 정보를 불러올 수 없습니다"
        description="잠시 후 다시 시도하거나 목록으로 돌아가세요."
        action={{ label: "다시 시도", onClick: load }}
      />
      <div className="text-center mt-2">
        <button className="btn-ghost text-xs" onClick={() => navigate("/")}>
          ← 목록으로
        </button>
      </div>
    </div>
  );

  if (!song) return null;

  const centralityPct = (song.centrality * 100).toFixed(1);

  const intervalLabels = song.normalized_chords.map((nc) => {
    const [ivl, qual] = nc.split(":");
    const roman = INTERVAL[ivl] ?? ivl;
    return qual === "min" ? roman.toLowerCase() : roman;
  });

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10">

      {/* 뒤로가기 */}
      <button
        className="btn-ghost text-xs mb-6 -ml-2"
        onClick={() => navigate(-1)}
        aria-label="뒤로가기"
      >
        ← 뒤로
      </button>

      {/* 헤더 */}
      <div className="mb-6">
        <div className="flex items-start gap-2 flex-wrap">
          <h1 className="text-2xl font-semibold text-[#1d1d1f]">{song.title}</h1>
          {song.source === "ai" && (
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-violet-100 text-violet-600 mt-1">AI 분석</span>
          )}
        </div>
        <p className="text-muted text-base mt-0.5">{song.artist}</p>
      </div>

      {/* 메타 스탯 — 모바일 2열 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[
          { label: "key", value: `${song.key} ${song.mode === "minor" ? "min" : "maj"}` },
          { label: "community", value: `C${song.community_id}` },
          { label: "centrality", value: `${centralityPct}%` },
          { label: "connections", value: song.degree },
        ].map((d) => (
          <div key={d.label} className="card text-center py-3 px-2">
            <p className="data-label">{d.label}</p>
            <p className="data-value font-mono truncate">{d.value}</p>
          </div>
        ))}
      </div>


      {/* 코드 진행 */}
      <div className="card mb-4 space-y-4">
        <div>
          <p className="data-label mb-2">chord progression</p>
          <ChordPills chords={song.raw_chords} />
        </div>

        {/* 인터벌 — 접기/펼치기 */}
        {intervalLabels.length > 0 && (
          <div>
            <button
              className="flex items-center gap-1.5 data-label hover:text-muted transition-colors"
              onClick={() => setShowInterval(v => !v)}
              aria-expanded={showInterval}
            >
              <span>interval (key-normalized)</span>
              <svg
                className={`w-3 h-3 transition-transform ${showInterval ? "rotate-180" : ""}`}
                fill="none" stroke="currentColor" viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {showInterval && (
              <div className="flex flex-wrap gap-1 mt-2">
                {intervalLabels.map((lbl, i) => (
                  <span
                    key={`${lbl}-${i}`}
                    className="text-xs font-mono px-2 py-0.5 rounded-md text-[#1d1d1f] bg-surface border border-line-light"
                  >
                    {lbl}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 추천 탭 */}
      <div className="flex gap-1 mb-3">
        <button
          className={`tab-btn ${tab === "similar" ? "tab-active" : "tab-inactive"}`}
          onClick={() => setTab("similar")}
        >
          유사 곡 {similar.length}
        </button>
        <div className="relative group">
          <button
            className={`tab-btn ${tab === "bridge" ? "tab-bridge" : "tab-inactive"}`}
            onClick={() => setTab("bridge")}
          >
            브릿지 {bridge.length}
          </button>
          {/* 브릿지 툴팁 */}
          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block z-10 pointer-events-none">
            <div className="bg-[#1d1d1f] text-white text-2xs rounded-lg px-2.5 py-1.5 whitespace-nowrap shadow-lg">
              다른 커뮤니티의 연결 곡 — 취향 확장
              <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-[#1d1d1f]" />
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        {tab === "similar" && (
          similar.length === 0
            ? <EmptyState icon="♪" title="유사 곡 없음" description="이 곡과 코드 진행이 겹치는 곡이 없습니다." />
            : <div className="divide-y divide-line-light -mx-1">
                {similar.map((r) => <SimilarSongRow key={r.song.id} r={r} />)}
              </div>
        )}
        {tab === "bridge" && (
          bridge.length === 0
            ? <EmptyState icon="🌉" title="브릿지 곡 없음" description="다른 커뮤니티로 연결되는 곡이 없습니다." />
            : <div className="divide-y divide-line-light -mx-1">
                {bridge.map((r) => <SimilarSongRow key={r.song.id} r={r} />)}
              </div>
        )}
      </div>
    </div>
  );
}
