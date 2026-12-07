"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useIsMediumUp, useReducedMotion } from "./use-media-query";
import styles from "./welcome.module.css";

type MenuPhase = "closed" | "open" | "closing";

const MENU_CLOSE_FALLBACK_MS = 400;

export function SiteHeader() {
  const isDesktop = useIsMediumUp();
  const prefersReducedMotion = useReducedMotion();

  const [phase, setPhase] = useState<MenuPhase>("closed");
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const finishClose = useCallback(() => {
    setPhase("closed");
  }, []);

  const requestClose = useCallback(
    (restoreFocus: boolean) => {
      if (restoreFocus) {
        triggerRef.current?.focus();
      }
      if (prefersReducedMotion) {
        finishClose();
        return;
      }
      setPhase("closing");
    },
    [finishClose, prefersReducedMotion]
  );

  function handleToggleClick() {
    if (phase === "open") {
      requestClose(true);
    } else {
      setPhase("open");
    }
  }

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mediaQuery = window.matchMedia("(min-width: 768px)");
    const handleViewportChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        finishClose();
      }
    };
    mediaQuery.addEventListener("change", handleViewportChange);
    return () =>
      mediaQuery.removeEventListener("change", handleViewportChange);
  }, [finishClose]);

  const isSheetRendered = !isDesktop && phase !== "closed";

  useEffect(() => {
    if (!isSheetRendered) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isSheetRendered]);

  useEffect(() => {
    if (isDesktop || phase !== "closing") {
      return;
    }
    const dialog = dialogRef.current;
    const handleAnimationEnd = (event: Event) => {
      if (event.target === dialog) {
        finishClose();
      }
    };
    dialog?.addEventListener("animationend", handleAnimationEnd);
    const timer = window.setTimeout(finishClose, MENU_CLOSE_FALLBACK_MS);
    return () => {
      dialog?.removeEventListener("animationend", handleAnimationEnd);
      window.clearTimeout(timer);
    };
  }, [finishClose, isDesktop, phase]);

  useEffect(() => {
    if (isDesktop || phase !== "open") {
      return;
    }

    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose(true);
        return;
      }

      if (event.key !== "Tab" || !dialogRef.current) {
        return;
      }

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) {
        return;
      }

      const first = focusable[0] as HTMLElement;
      const last = focusable[focusable.length - 1] as HTMLElement;
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !dialogRef.current.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialogRef.current.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isDesktop, phase, requestClose]);

  const isExpanded = !isDesktop && phase === "open";

  const backdropClassName = prefersReducedMotion
    ? styles.menuBackdrop
    : `${styles.menuBackdrop} ${
        phase === "closing"
          ? styles.menuBackdropClosing
          : styles.menuBackdropOpen
      }`;

  const sheetClassName = prefersReducedMotion
    ? styles.menuSheet
    : `${styles.menuSheet} ${
        phase === "closing" ? styles.menuSheetClosing : styles.menuSheetOpening
      }`;

  return (
    <>
      <header className={styles.nav}>
        <div className={`${styles.container} ${styles.navInner}`}>
          <Link href="/" className={styles.wordmark}>
            Clufit
          </Link>

          {isDesktop ? (
            <>
              <nav aria-label="Clufit" className={styles.desktopNav}>
                <ul className={styles.navLinks}>
                  <li>
                    <a href="#what-it-does" className={styles.navLink}>
                      What it does
                    </a>
                  </li>
                </ul>
              </nav>

              <Link href="/activate" className={styles.buttonPrimaryCompact}>
                Get Started
              </Link>
            </>
          ) : (
            <button
              ref={triggerRef}
              type="button"
              className={styles.menuButton}
              aria-label={isExpanded ? "Close menu" : "Open menu"}
              aria-expanded={isExpanded}
              aria-controls="mobile-menu-dialog"
              onClick={handleToggleClick}
            >
              {isExpanded ? (
                <X className={styles.menuIcon} aria-hidden="true" />
              ) : (
                <Menu className={styles.menuIcon} aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </header>

      {isSheetRendered ? (
        <div className={styles.menuOverlay}>
          <div
            className={backdropClassName}
            aria-hidden="true"
            onClick={() => requestClose(true)}
          />
          <div
            ref={dialogRef}
            id="mobile-menu-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className={sheetClassName}
          >
            <div className={styles.menuSheetHeader}>
              <button
                ref={closeButtonRef}
                type="button"
                className={styles.menuCloseButton}
                aria-label="Close menu"
                onClick={() => requestClose(true)}
              >
                <X className={styles.menuIcon} aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Menu" className={styles.menuSheetNav}>
              <a
                href="#what-it-does"
                className={styles.menuNavLink}
                onClick={() => requestClose(false)}
              >
                What it does
              </a>
              <Link
                href="/activate"
                className={styles.buttonPrimary}
                onClick={() => requestClose(false)}
              >
                Get Started
              </Link>
            </nav>
          </div>
        </div>
      ) : null}
    </>
  );
}
