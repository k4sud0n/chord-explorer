import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import SearchBar from "../components/SearchBar";
import { SongCard } from "../components/SongCard";
import ChordInputPanel from "../components/ChordInputPanel";
import AiResultCard from "../components/AiResultCard";
import EmptyState from "../components/EmptyState";
import Spinner from "../components/Spinner";
import { analyzeProgression, aiAnalyzeSong } from "../api/client";
import { useInfiniteSongs } from "../hooks/useInfiniteSongs";
import type { AiAnalysisResult, SimilarSong } from "../types";
import { SimilarSongRow } from "../components/SongCard";

export default function HomePage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [analyzeResults, setAnalyzeResults] = useState<SimilarSong[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // AI fallback
  const [aiResult, setAiResult] = useState<AiAnalysisResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const prevLoadingRef = useRef(false);

  // 언마운트 시 타이머 정리
  useEffect(() => () => clearTimeout(aiTimerRef.current), []);

  // 무한 스크롤 훅
  const { songs, loading: songsLoading, loadingMore, hasMore, loadMore } = useInfiniteSongs(searchQuery);

  // 스크롤 센티넬 (IntersectionObserver)
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) loadMore(); },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore]);

  const handleAnalyze = async (chords: string[], key: string, ngram: 2 | 3) => {
    setAnalyzing(true);
    setAnalyzeResults([]);
    try {
      setAnalyzeResults(await analyzeProgression(chords, key, 10, ngram));
    } catch {
      setAnalyzeResults([]);
    } finally {
      setAnalyzing(false);
    }
  };

  const triggerAi = useCallback(async (query: string) => {
    const parts = query.split(/\s*-\s*/);
    const title = parts[0].trim();
    const artist = parts.length > 1 ? parts.slice(1).join(" - ").trim() : "";
    if (!title) return;
    setAiLoading(true);
    setAiResult(null);
    setAiError(null);
    try {
      setAiResult(await aiAnalyzeSong(title, artist));
    } catch (e: unknown) {
      const msg = axios.isAxiosError(e) ? e.response?.data?.detail : undefined;
      if (msg && !msg.includes("OPENROUTER_API_KEY")) setAiError(msg);
    } finally {
      setAiLoading(false);
    }
  }, []);

  // 쿼리 변경 시 AI 상태·타이머 초기화
  useEffect(() => {
    clearTimeout(aiTimerRef.current);
    setAiResult(null);
    setAiError(null);
    setAiLoading(false);
    setHasSearched(false);
    prevLoadingRef.current = false;
  }, [searchQuery]);

  // 초기 로드 완료 시 AI 트리거 판단 (loading true→false 전환에만 반응)
  useEffect(() => {
    const prevLoading = prevLoadingRef.current;
    prevLoadingRef.current = songsLoading;
    if (!prevLoading || songsLoading || !searchQuery) return;
    setHasSearched(true);
    clearTimeout(aiTimerRef.current);
    if (songs.length === 0) {
      aiTimerRef.current = setTimeout(() => triggerAi(searchQuery), 500);
    } else if (searchQuery.includes(" - ")) {
      triggerAi(searchQuery);
    }
  }, [songsLoading, songs.length, searchQuery, triggerAi]);

  const handleSearchClear = () => setSearchQuery("");

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-10 sm:space-y-12">



      {/* ── 코드 분석기 ── */}
      <section>
        <p className="section-label">chord analyzer</p>
        <div className="card">
          <ChordInputPanel onSearch={handleAnalyze} loading={analyzing} />
        </div>

        {analyzing && (
          <div className="mt-4 flex items-center gap-2 text-sm text-muted">
            <Spinner size="sm" />
            계산 중…
          </div>
        )}

        {!analyzing && analyzeResults.length > 0 && (
          <div className="card mt-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs text-muted">유사 곡 {analyzeResults.length}개</p>
              <button className="btn-ghost text-xs" onClick={() => setAnalyzeResults([])}>
                지우기
              </button>
            </div>
            <div className="divide-y divide-line-light -mx-1">
              {analyzeResults.map((r) => <SimilarSongRow key={r.song.id} r={r} />)}
            </div>
          </div>
        )}
      </section>

      {/* ── 곡 데이터베이스 ── */}
      <section>
        <p className="section-label">song database</p>

        <SearchBar
          onQueryChange={setSearchQuery}
          onClear={handleSearchClear}
          aiLoading={aiLoading}
        />

        {/* AI 에러 */}
        {aiError && (
          <div className="card mt-4 flex items-center justify-between gap-3">
            <p className="text-sm text-rose-500">{aiError}</p>
            <button className="btn-ghost text-xs flex-shrink-0" onClick={() => setAiError(null)}>
              닫기
            </button>
          </div>
        )}

        {/* AI 결과 */}
        {aiResult && <AiResultCard result={aiResult} />}

        {/* 곡 목록 — AI 결과가 있고 DB 결과도 없으면 카드 자체를 숨김 */}
        {(!aiResult || songs.length > 0 || songsLoading) && <div className="card mt-4">
          {/* 검색 중이고 첫 로드 */}
          {songsLoading && songs.length === 0 && (
            <div className="flex justify-center py-8">
              <Spinner size="md" />
            </div>
          )}

          {/* 결과 헤더 */}
          {!songsLoading && searchQuery && songs.length > 0 && (
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs text-muted">
                "{searchQuery}" — {songs.length}곡{hasMore ? "+" : ""}
              </p>
              <button
                className="btn-ghost text-xs text-violet-500 hover:text-violet-600"
                onClick={() => triggerAi(searchQuery)}
                title="제목 - 아티스트 형식으로 입력하면 자동으로 AI 분석"
              >
                ✦ AI로 분석
              </button>
            </div>
          )}

          {/* 결과 목록 */}
          {songs.length > 0 && (
            <div className="divide-line-light -mx-1">
              {songs.map((s) => <SongCard key={s.id} song={s} />)}
            </div>
          )}

          {/* 빈 상태 */}
          {!songsLoading && songs.length === 0 && hasSearched && !aiResult && !aiLoading && (
            <EmptyState icon="♩" title="검색 결과 없음" description="다른 검색어를 시도해 보세요" />
          )}
          {!songsLoading && songs.length === 0 && !searchQuery && (
            <EmptyState icon="◎" title="데이터베이스 준비 중" description="python pipeline/run_all.py 를 먼저 실행하세요" />
          )}

        </div>}

        {/* 센티넬 — card 바깥에 위치해야 하단 padding 문제 없음 */}
        <div ref={sentinelRef}>
          {loadingMore && (
            <div className="flex justify-center py-4">
              <Spinner size="sm" />
            </div>
          )}
          {!hasMore && songs.length > 20 && (
            <p className="text-center text-2xs text-subtle py-4">전체 {songs.length}곡</p>
          )}
        </div>
      </section>

    </div>
  );
}
