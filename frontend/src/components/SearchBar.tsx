import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { searchSongs } from "../api/client";
import type { SongSummary } from "../types";
import Spinner from "./Spinner";

const SUGGESTION_LIMIT = 8;
const SEARCH_DEBOUNCE_MS = 280;

interface Props {
  onQueryChange?: (query: string) => void;
  onClear?: () => void;
  aiLoading?: boolean;
}

export default function SearchBar({ onQueryChange, onClear, aiLoading }: Props) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SongSummary[]>([]);
  const [dbLoading, setDbLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const navigate = useNavigate();
  const timerRef = useRef<ReturnType<typeof setTimeout>>();
  const wrapRef = useRef<HTMLDivElement>(null);

  // 콜백 ref — useEffect deps에 함수 추가 시 무한 루프 방지
  const onQueryRef = useRef(onQueryChange);
  useEffect(() => { onQueryRef.current = onQueryChange; }, [onQueryChange]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    clearTimeout(timerRef.current);
    setActiveIdx(-1);
    if (!query.trim()) {
      setSuggestions([]);
      setOpen(false);
      onQueryRef.current?.("");
      return;
    }
    setDbLoading(true);
    timerRef.current = setTimeout(async () => {
      try {
        const r = await searchSongs(query, SUGGESTION_LIMIT);
        setSuggestions(r);
        setOpen(r.length > 0);
        onQueryRef.current?.(query.trim());
      } finally {
        setDbLoading(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    // cleanup: 타이머 정리
    return () => clearTimeout(timerRef.current);
  }, [query]);

  const select = useCallback((s: SongSummary) => {
    setOpen(false);
    navigate(`/song/${s.id}`);
  }, [navigate]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open || suggestions.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx(i => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx(i => Math.max(i - 1, -1));
    } else if (e.key === "Enter" && activeIdx >= 0) {
      e.preventDefault();
      select(suggestions[activeIdx]);
    } else if (e.key === "Escape") {
      setOpen(false);
      setActiveIdx(-1);
    }
  };

  const isLoading = dbLoading || aiLoading;

  return (
    <div ref={wrapRef} className="relative w-full">
      <div className="relative">
        <svg
          className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-subtle pointer-events-none"
          fill="none" stroke="currentColor" viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>

        <input
          className={`input-base pl-10 pr-20 ${aiLoading ? "ai-active" : ""}`}
          placeholder="곡 제목 또는 아티스트 (예: Wonderwall - Oasis)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          onKeyDown={handleKeyDown}
          aria-label="곡 검색"
          aria-autocomplete="list"
          aria-expanded={open}
          role="combobox"
          aria-controls="search-listbox"
        />

        <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
          {aiLoading && (
            <span className="text-2xs font-semibold text-violet-500 tracking-wider pointer-events-none">AI</span>
          )}
          {isLoading && (
            <Spinner size="sm" color={aiLoading ? "violet" : "accent"} />
          )}
          {!isLoading && query && (
            <button
              className="w-4 h-4 flex items-center justify-center text-subtle hover:text-muted transition-colors"
              onClick={() => { setQuery(""); setSuggestions([]); setOpen(false); onClear?.(); }}
              aria-label="검색어 지우기"
              tabIndex={-1}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {open && suggestions.length > 0 && (
        <div
          id="search-listbox"
          className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-line rounded-2xl shadow-xl shadow-black/8 z-50 overflow-hidden"
          role="listbox"
        >
          {suggestions.map((s, i) => (
            <button
              key={s.id}
              role="option"
              aria-selected={i === activeIdx}
              className={`w-full text-left px-4 py-2.5 transition-colors text-sm flex items-center gap-3 ${
                i < suggestions.length - 1 ? "border-b border-line-light" : ""
              } ${i === activeIdx ? "bg-surface" : "hover:bg-surface"}`}
              onClick={() => select(s)}
            >
              <span className="flex-1 min-w-0">
                <span className="font-medium text-[#1d1d1f]">{s.title}</span>
                <span className="text-muted ml-2">{s.artist}</span>
              </span>
              <span className="text-subtle font-mono text-xs flex-shrink-0">{s.key}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
