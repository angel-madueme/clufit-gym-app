"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import { ButtonHoverContent } from "./button-hover-content";
import { useIsMediumUp, useReducedMotion } from "./use-media-query";
import styles from "./welcome.module.css";

type MenuPhase = "closed" | "opening" | "open" | "closing";

const MENU_CLOSE_FALLBACK_MS = 560;

export function SiteHeader({
  legalView = false,
  onLegalHome,
}: {
  legalView?: boolean;
  onLegalHome?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const isDesktop = useIsMediumUp();
  const prefersReducedMotion = useReducedMotion();

  const [phase, setPhase] = useState<MenuPhase>("closed");
  const headerRef = useRef<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const finishClose = useCallback(() => {
    setPhase("closed");
  }, []);

  const clearBackgroundInert = useCallback(() => {
    const headerEl = headerRef.current;
    if (!headerEl) {
      return;
    }
    headerEl.removeAttribute("inert");
    const parent = headerEl.parentElement;
    if (!parent) {
      return;
    }
    for (const child of Array.from(parent.children)) {
      if (child instanceof HTMLElement && !child.dataset.menuOverlay) {
        child.removeAttribute("inert");
      }
    }
  }, []);

  const requestClose = useCallback(
    (restoreFocus: boolean) => {
      clearBackgroundInert();
      if (restoreFocus) {
        triggerRef.current?.focus();
      }
      if (prefersReducedMotion) {
        finishClose();
        return;
      }
      setPhase("closing");
    },
    [clearBackgroundInert, finishClose, prefersReducedMotion]
  );

  function handleToggleClick() {
    if (phase === "opening" || phase === "open") {
      requestClose(true);
    } else {
      setPhase(prefersReducedMotion ? "open" : "opening");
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
        clearBackgroundInert();
        finishClose();
      }
    };
    mediaQuery.addEventListener("change", handleViewportChange);
    return () =>
      mediaQuery.removeEventListener("change", handleViewportChange);
  }, [clearBackgroundInert, finishClose]);

  const isSheetRendered = !legalView && !isDesktop && phase !== "closed";
  const isSheetActive =
    !legalView && !isDesktop && (phase === "opening" || phase === "open");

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
    const headerEl = headerRef.current;
    if (!headerEl || !isSheetActive) {
      return;
    }
    const affected: { element: HTMLElement; wasInert: boolean }[] = [
      { element: headerEl, wasInert: headerEl.hasAttribute("inert") },
    ];
    headerEl.setAttribute("inert", "");

    const parent = headerEl.parentElement;
    if (parent) {
      for (const child of Array.from(parent.children)) {
        if (
          child instanceof HTMLElement &&
          child !== headerEl &&
          !child.dataset.menuOverlay
        ) {
          affected.push({
            element: child,
            wasInert: child.hasAttribute("inert"),
          });
          child.setAttribute("inert", "");
        }
      }
    }

    return () => {
      for (const entry of affected) {
        if (!entry.wasInert) {
          entry.element.removeAttribute("inert");
        }
      }
    };
  }, [isSheetActive]);

  useEffect(() => {
    if (isDesktop || phase !== "opening") {
      return;
    }
    let frameId = 0;
    let fallbackTimer = 0;
    const dialog = dialogRef.current;
    if (typeof window.requestAnimationFrame === "function") {
      frameId = window.requestAnimationFrame(() => {
        // Commit the initial off-screen translateX(100%) style before opening on the next frame.
        dialog?.getBoundingClientRect();
        setPhase("open");
      });
    } else {
      fallbackTimer = window.setTimeout(() => {
        dialog?.getBoundingClientRect();
        setPhase("open");
      }, 0);
    }
    return () => {
      if (frameId && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(frameId);
      }
      if (fallbackTimer) {
        window.clearTimeout(fallbackTimer);
      }
    };
  }, [isDesktop, phase]);

  useEffect(() => {
    if (isDesktop || phase !== "closing") {
      return;
    }
    const dialog = dialogRef.current;
    const handleTransitionEnd = (event: TransitionEvent) => {
      if (
        event.target === dialog &&
        (!event.propertyName || event.propertyName === "transform")
      ) {
        finishClose();
      }
    };
    dialog?.addEventListener(
      "transitionend",
      handleTransitionEnd as EventListener
    );
    const timer = window.setTimeout(finishClose, MENU_CLOSE_FALLBACK_MS);
    return () => {
      dialog?.removeEventListener(
        "transitionend",
        handleTransitionEnd as EventListener
      );
      window.clearTimeout(timer);
    };
  }, [finishClose, isDesktop, phase]);

  useEffect(() => {
    if (!isSheetActive) {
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
  }, [isSheetActive, requestClose]);

  const isExpanded = isSheetActive;

  const backdropClassName =
    phase === "open"
      ? `${styles.menuBackdrop} ${styles.menuBackdropOpen}`
      : styles.menuBackdrop;

  const sheetClassName =
    phase === "open"
      ? `${styles.menuSheet} ${styles.menuSheetOpen}`
      : styles.menuSheet;

  return (
    <>
      <header ref={headerRef} className={styles.nav}>
        <div className={`${styles.container} ${styles.navInner}`}>
          {legalView ? (
            <Link href="/" className={styles.wordmark} onClick={onLegalHome}>
              Clufit
            </Link>
          ) : (
            <Link href="/" className={styles.wordmark}>
              Clufit
            </Link>
          )}

          {legalView ? null : isDesktop ? (
            <>
              <nav aria-label="Clufit" className={styles.desktopNav}>
                <ul className={styles.navLinks}>
                  <li>
                    <a href="#features" className={styles.navLink}>
                      Features
                    </a>
                  </li>
                </ul>
              </nav>

              <Link
                href="/activate"
                className={`${styles.buttonPrimaryCompact} ${styles.buttonHover}`}
              >
                <ButtonHoverContent>Get Started</ButtonHoverContent>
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
        <div className={styles.menuOverlay} data-menu-overlay="true">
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
                href="#features"
                className={`${styles.navLink} ${styles.menuNavLink}`}
                onClick={() => requestClose(false)}
              >
                Features
              </a>
              <div className={styles.menuSheetActions}>
                <Link
                  href="/activate"
                  className={`${styles.buttonPrimary} ${styles.buttonHover}`}
                  onClick={() => requestClose(false)}
                >
                  <ButtonHoverContent>Get Started</ButtonHoverContent>
                </Link>
              </div>
            </nav>
          </div>
        </div>
      ) : null}
    </>
  );
}
