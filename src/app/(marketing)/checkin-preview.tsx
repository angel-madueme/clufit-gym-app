"use client";

import { useEffect, useRef, useState } from "react";
import { useHasMounted, useReducedMotion } from "./use-media-query";
import styles from "./welcome.module.css";

const CHECKIN_DOT_INDICES = Array.from({ length: 12 }, (_, index) => index);

export function CheckinPreview() {
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const pointerDownRef = useRef(false);
  const hasMounted = useHasMounted();
  const prefersReducedMotion = useReducedMotion();

  const [hasEntered, setHasEntered] = useState(false);
  const [playCount, setPlayCount] = useState(0);

  const isReducedMotion = hasMounted && prefersReducedMotion;
  const hasObserverSupport =
    hasMounted &&
    typeof window !== "undefined" &&
    typeof window.IntersectionObserver === "function";

  useEffect(() => {
    const element = cardRef.current;
    if (
      !element ||
      prefersReducedMotion ||
      typeof window === "undefined" ||
      typeof window.IntersectionObserver !== "function"
    ) {
      return;
    }

    const observer = new window.IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting) {
          setHasEntered(true);
          setPlayCount((count) => Math.max(count, 1));
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [prefersReducedMotion]);

  function triggerReplay() {
    if (isReducedMotion) {
      return;
    }
    setHasEntered(true);
    setPlayCount((count) =>
      hasEntered || !hasObserverSupport ? Math.max(count, 1) + 1 : 1
    );
  }

  function handlePointerDown() {
    pointerDownRef.current = true;
  }

  function handleFocus() {
    if (pointerDownRef.current) {
      return;
    }
    triggerReplay();
  }

  function handleClick() {
    pointerDownRef.current = false;
    triggerReplay();
  }

  function resetPointerDown() {
    pointerDownRef.current = false;
  }

  const effectiveEntered =
    hasMounted && !isReducedMotion && (hasEntered || !hasObserverSupport);
  const effectivePlayCount = isReducedMotion
    ? 0
    : effectiveEntered
      ? Math.max(playCount, 1)
      : playCount;

  const animationState = isReducedMotion
    ? "static"
    : effectiveEntered
      ? "playing"
      : "idle";

  return (
    <button
      ref={cardRef}
      type="button"
      className={styles.narrowCard}
      data-animation-state={animationState}
      data-play-count={effectivePlayCount}
      onMouseEnter={triggerReplay}
      onPointerDown={handlePointerDown}
      onPointerCancel={resetPointerDown}
      onFocus={handleFocus}
      onBlur={resetPointerDown}
      onClick={handleClick}
    >
      <span className={styles.narrowCardHeader}>
        <span className={styles.sampleBadge}>Sample</span>
      </span>

      <span className={styles.narrowCardStat}>12 days this month.</span>

      <span
        key={isReducedMotion ? "static" : effectivePlayCount}
        className={styles.checkinDots}
        aria-hidden="true"
      >
        {CHECKIN_DOT_INDICES.map((dotIndex) => (
          <span key={dotIndex} className={styles.checkinDotTrack}>
            <span className={styles.checkinDotFill} />
          </span>
        ))}
      </span>
    </button>
  );
}
