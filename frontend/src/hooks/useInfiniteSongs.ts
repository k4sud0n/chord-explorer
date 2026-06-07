import { useState, useEffect, useRef, useCallback } from "react";
import { searchSongs } from "../api/client";
import type { SongSummary } from "../types";

const PAGE_SIZE = 20;

export function useInfiniteSongs(query: string) {
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const offsetRef = useRef(0);
  const queryRef = useRef(query);

  useEffect(() => {
    queryRef.current = query;
    offsetRef.current = 0;
    setSongs([]);
    setHasMore(true);
    setLoading(true);

    let cancelled = false;

    searchSongs(query, PAGE_SIZE, 0)
      .then((r) => {
        if (cancelled) return;
        setSongs(r);
        offsetRef.current = r.length;
        setHasMore(r.length === PAGE_SIZE);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [query]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const r = await searchSongs(queryRef.current, PAGE_SIZE, offsetRef.current);
      setSongs((prev) => [...prev, ...r]);
      offsetRef.current += r.length;
      setHasMore(r.length === PAGE_SIZE);
    } catch {
      // 실패 시 조용히 무시
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore]);

  return { songs, loading, loadingMore, hasMore, loadMore };
}
