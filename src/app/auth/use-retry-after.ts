"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function retryAfterDeadline(value: string | null, nowMs: number): number {
  const seconds = value === null || value.trim() === "" ? NaN : Number(value);
  const deadline = Number.isFinite(seconds)
    ? nowMs + Math.max(0, seconds) * 1000
    : Date.parse(value ?? "");
  return Number.isFinite(deadline) && deadline > nowMs ? deadline : nowMs + 1000;
}

/** Keeps server throttles in memory only; never stores form values. */
export function useRetryAfter() {
  const [deadline, setDeadline] = useState(0);
  const deadlineRef = useRef(0);
  const observe = useCallback((response: Response) => {
    if (response.status !== 429) return;
    deadlineRef.current = Math.max(
      deadlineRef.current,
      retryAfterDeadline(response.headers.get("Retry-After"), Date.now()),
    );
    setDeadline(deadlineRef.current);
  }, []);
  const isBlocked = useCallback(() => deadlineRef.current > Date.now(), []);
  useEffect(() => {
    if (!deadline) return;
    let timer: ReturnType<typeof setTimeout>;
    const expire = () => {
      const remaining = deadlineRef.current - Date.now();
      if (remaining > 0) timer = setTimeout(expire, Math.min(remaining, 2_147_483_647));
      else { deadlineRef.current = 0; setDeadline(0); }
    };
    expire();
    return () => clearTimeout(timer);
  }, [deadline]);
  return { blocked: deadline > 0, isBlocked, observe };
}
