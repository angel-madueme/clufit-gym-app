"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import styles from "./error-alert.module.css";

interface AuthErrorAlertProps {
  id: string;
  message?: string;
  live?: "assertive" | "polite";
}

/**
 * Reusable form-level alert container (left-aligned icon and text).
 * Announces with role="alert" by default (or role="status" when polite) without moving focus
 * and scrolls into view only if clipped.
 */
export function AuthErrorAlert({
  id,
  message,
  live = "assertive",
}: AuthErrorAlertProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!message || !element) {
      return;
    }

    const rect = element.getBoundingClientRect();
    const viewportHeight =
      window.innerHeight || document.documentElement.clientHeight;
    const viewportWidth =
      window.innerWidth || document.documentElement.clientWidth;

    const isFullyVisible =
      rect.top >= 0 &&
      rect.left >= 0 &&
      rect.bottom <= viewportHeight &&
      rect.right <= viewportWidth;

    if (!isFullyVisible && typeof element.scrollIntoView === "function") {
      const reducedMotion =
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ??
        false;
      element.scrollIntoView({
        behavior: reducedMotion ? "instant" : "smooth",
        block: "nearest",
      });
    }
  }, [message]);

  if (!message) {
    return null;
  }

  return (
    <div
      id={id}
      ref={containerRef}
      className={styles.alert}
      role={live === "polite" ? "status" : "alert"}
      aria-live={live === "polite" ? "polite" : undefined}
      aria-atomic={live === "polite" ? "true" : undefined}
    >
      <span className={styles.iconSlot} aria-hidden="true">
        <CircleAlert className={styles.icon} />
      </span>
      <span>{message}</span>
    </div>
  );
}
