"use client";

import { X } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "@/app/(marketing)/use-media-query";
import { authCopy } from "@/content/auth-copy";
import styles from "./snackbar.module.css";

export const SNACKBAR_AUTO_DISMISS_MS = 6_000;
const SNACKBAR_EXIT_FALLBACK_MS = 350;

interface ActiveSnackbar {
  id: number;
  message: string;
  closing: boolean;
}

export interface SnackbarContextValue {
  showSnackbar: (message: string) => void;
  dismissSnackbar: () => void;
  registerModalHost: (element: HTMLElement | null) => void;
}

const SnackbarContext = createContext<SnackbarContextValue | null>(null);

export function useSnackbar(): SnackbarContextValue {
  const ctx = useContext(SnackbarContext);
  if (!ctx) {
    throw new Error("useSnackbar must be used inside SnackbarProvider.");
  }
  return ctx;
}

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [snackbar, setSnackbar] = useState<ActiveSnackbar | null>(null);
  const [modalHost, setModalHost] = useState<HTMLElement | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const reducedMotion = useReducedMotion();
  const nextIdRef = useRef(1);
  const remainingMsRef = useRef(SNACKBAR_AUTO_DISMISS_MS);
  const timerStartedAtRef = useRef<number | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const exitTimeoutRef = useRef<number | null>(null);

  const clearAutoTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (timerStartedAtRef.current !== null) {
      const elapsed = Date.now() - timerStartedAtRef.current;
      remainingMsRef.current = Math.max(0, remainingMsRef.current - elapsed);
      timerStartedAtRef.current = null;
    }
  }, []);

  const clearExitTimer = useCallback(() => {
    if (exitTimeoutRef.current !== null) {
      window.clearTimeout(exitTimeoutRef.current);
      exitTimeoutRef.current = null;
    }
  }, []);

  const dismissSnackbar = useCallback(() => {
    clearAutoTimer();
    setSnackbar((current) => {
      if (!current || current.closing) {
        return current;
      }
      return { ...current, closing: true };
    });
  }, [clearAutoTimer]);

  const showSnackbar = useCallback(
    (message: string) => {
      clearAutoTimer();
      clearExitTimer();
      const id = nextIdRef.current;
      nextIdRef.current += 1;
      remainingMsRef.current = SNACKBAR_AUTO_DISMISS_MS;
      setIsPaused(false);
      setSnackbar({ id, message, closing: false });
    },
    [clearAutoTimer, clearExitTimer],
  );

  const registerModalHost = useCallback((element: HTMLElement | null) => {
    setModalHost(element);
  }, []);

  useEffect(() => {
    if (!snackbar || snackbar.closing || isPaused) {
      clearAutoTimer();
      return;
    }

    const delay = Math.max(0, remainingMsRef.current);
    timerStartedAtRef.current = Date.now();
    timeoutRef.current = window.setTimeout(() => {
      timeoutRef.current = null;
      timerStartedAtRef.current = null;
      remainingMsRef.current = 0;
      dismissSnackbar();
    }, delay);

    return () => {
      clearAutoTimer();
    };
  }, [snackbar, isPaused, clearAutoTimer, dismissSnackbar]);

  useEffect(() => {
    if (!snackbar || !snackbar.closing) {
      return;
    }
    const closingId = snackbar.id;
    exitTimeoutRef.current = window.setTimeout(() => {
      setSnackbar((current) =>
        current && current.id === closingId && current.closing ? null : current,
      );
      exitTimeoutRef.current = null;
    }, SNACKBAR_EXIT_FALLBACK_MS);

    return () => {
      clearExitTimer();
    };
  }, [snackbar, clearExitTimer]);

  const portalTarget =
    modalHost ?? (typeof document !== "undefined" ? document.body : null);

  const snackbarNode =
    snackbar && portalTarget
      ? createPortal(
          <div
            className={`${styles.viewport} ${reducedMotion ? styles.reducedMotion : ""}`}
            data-snackbar-portal={modalHost ? "dialog" : "page"}
          >
            <div
              key={snackbar.id}
              className={`${styles.snackbar} ${
                snackbar.closing ? styles.snackbarClosing : styles.snackbarEntering
              }`}
              role="status"
              aria-live="polite"
              aria-atomic="true"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              onFocus={() => setIsPaused(true)}
              onBlur={(event) => {
                if (
                  !event.currentTarget.contains(
                    event.relatedTarget as Node | null,
                  )
                ) {
                  setIsPaused(false);
                }
              }}
              onAnimationEnd={(event) => {
                if (
                  snackbar.closing &&
                  event.currentTarget === event.target
                ) {
                  clearExitTimer();
                  setSnackbar((current) =>
                    current && current.id === snackbar.id && current.closing
                      ? null
                      : current,
                  );
                }
              }}
            >
              <span className={styles.leadingGroup}>
                <span className={styles.badge} aria-hidden="true">
                  <svg className={styles.tickSvg} viewBox="0 0 24 24">
                    <path
                      className={styles.tickPath}
                      pathLength={1}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </span>
                <span className={styles.message}>{snackbar.message}</span>
              </span>
              <button
                type="button"
                className={styles.closeButton}
                aria-label={authCopy.snackbar.closeLabel}
                onClick={(event) => {
                  event.stopPropagation();
                  dismissSnackbar();
                }}
              >
                <X className={styles.closeIcon} aria-hidden="true" />
              </button>
            </div>
          </div>,
          portalTarget,
        )
      : null;

  return (
    <SnackbarContext.Provider
      value={{ showSnackbar, dismissSnackbar, registerModalHost }}
    >
      {children}
      {snackbarNode}
    </SnackbarContext.Provider>
  );
}
