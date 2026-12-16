"use client";

import { CheckCircle2, CircleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import styles from "./error-alert.module.css";

interface AuthErrorAlertProps {
  id: string;
  message?: string;
  live?: "assertive" | "polite";
  variant?: "error" | "success";
}

/**
 * Reusable form-level alert container (left-aligned icon and text).
 * Announces with role="alert" by default (or role="status" when polite/success) without moving focus
 * and scrolls into view only if clipped.
 */
export function AuthErrorAlert({
  id,
  message,
  live,
  variant = "error",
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

  const effectiveLive = live ?? (variant === "success" ? "polite" : "assertive");
  const Icon = variant === "success" ? CheckCircle2 : CircleAlert;

  return (
    <div
      id={id}
      ref={containerRef}
      className={
        variant === "success" ? `${styles.alert} ${styles.success}` : styles.alert
      }
      role={effectiveLive === "polite" ? "status" : "alert"}
      aria-live={effectiveLive === "polite" ? "polite" : undefined}
      aria-atomic={effectiveLive === "polite" ? "true" : undefined}
    >
      <span className={styles.iconSlot} aria-hidden="true">
        <Icon className={styles.icon} />
      </span>
      <span>{message}</span>
    </div>
  );
}
