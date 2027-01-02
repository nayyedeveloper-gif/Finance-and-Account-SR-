"use client";

import type { Dispatch, SetStateAction } from "react";
import { useState, useEffect, useCallback, useRef } from "react";
import { api, ApiError } from "@/lib/api";
import { toast } from "sonner";

interface UseApiState<T> {
  data: T | null;
  meta: Record<string, unknown> | null;
  loading: boolean;
  /** True only on the first load (no data yet). Use for full-page skeletons. */
  initialLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  setData: Dispatch<SetStateAction<T | null>>;
}

export function useApi<T>(endpoint: string | null): UseApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [meta, setMeta] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(!!endpoint);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);
  const requestIdRef = useRef(0);
  const [prevEndpoint, setPrevEndpoint] = useState(endpoint);

  // Hard-reset only when the resource path changes (e.g. stock type).
  // Query-param changes (search/page) keep rows visible for type-to-search.
  if (prevEndpoint !== endpoint) {
    const prevPath = prevEndpoint?.split("?")[0] ?? null;
    const nextPath = endpoint?.split("?")[0] ?? null;
    setPrevEndpoint(endpoint);
    if (prevPath !== nextPath) {
      setData(null);
      hasLoadedRef.current = false;
    }
  }

  const fetchData = useCallback(async () => {
    if (!endpoint) return;
    const requestId = ++requestIdRef.current;
    // Soft refresh: keep showing existing rows while refetching after create/update
    if (!hasLoadedRef.current) {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await api.get<T>(endpoint);
      if (requestId !== requestIdRef.current) return;
      setData(res.data);
      setMeta(
        res.meta && typeof res.meta === "object"
          ? (res.meta as Record<string, unknown>)
          : null,
      );
      hasLoadedRef.current = true;
    } catch (err: any) {
      if (requestId !== requestIdRef.current) return;
      const msg = err instanceof ApiError ? err.message : "Failed to fetch data";
      setError(msg);
      toast.error(msg);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [endpoint]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return {
    data,
    meta,
    loading,
    initialLoading: loading && !hasLoadedRef.current && data === null,
    error,
    refetch: fetchData,
    setData,
  };
}

export function useApiMutation() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mutate = useCallback(
    async <T>(
      endpoint: string,
      method: "POST" | "PUT" | "PATCH" | "DELETE" = "POST",
      body?: any,
      successMsg?: string
    ): Promise<T | null> => {
      setLoading(true);
      setError(null);
      try {
        let res;
        if (method === "POST") res = await api.post<T>(endpoint, body);
        else if (method === "PUT") res = await api.put<T>(endpoint, body);
        else if (method === "PATCH") res = await api.patch<T>(endpoint, body);
        else res = await api.delete<T>(endpoint, body);

        // Some endpoints signal failure in a 200 body ({ success: false, ... })
        if ((res as any)?.success === false) {
          const msg = (res as any)?.message || "Operation failed";
          setError(msg);
          toast.error(msg);
          return null;
        }

        if (successMsg) toast.success(successMsg);
        // Some endpoints return success without `data` — keep truthy so `if (saved)` still refetches
        return (res.data ?? true) as T;
      } catch (err: any) {
        let msg = err instanceof ApiError ? err.message : "Operation failed";
        if (err instanceof ApiError && err.errors) {
          const details = Object.values(err.errors).flat().filter(Boolean);
          if (details.length) msg = details.join(" · ");
        }
        setError(msg);
        toast.error(msg);
        return null;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return { mutate, loading, error };
}
