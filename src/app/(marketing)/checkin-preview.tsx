"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "./use-media-query";
import styles from "./welcome.module.css";

const CHECKIN_DOT_INDICES = Array.from({ length: 12 }, (_, index) => index);

export function CheckinPreview() {
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const pointerDownRef = useRef(false);
  const prefersReducedMotion = useReducedMotion();

  const [hasEntered, setHasEntered] = useState(
    () =>
      typeof window === "undefined" ||
      typeof window.IntersectionObserver !== "function"
  );
  const [playCount, setPlayCount] = useState(1);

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
    if (prefersReducedMotion) {
      return;
    }
    setHasEntered(true);
    setPlayCount((count) => count + 1);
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

  const animationState = prefersReducedMotion
    ? "static"
    : hasEntered
      ? "playing"
      : "idle";

  return (
    <button
      ref={cardRef}
      type="button"
      className={styles.narrowCard}
      data-animation-state={animationState}
      data-play-count={playCount}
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
        key={prefersReducedMotion ? "static" : playCount}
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
