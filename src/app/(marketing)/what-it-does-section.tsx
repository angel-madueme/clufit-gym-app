"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarCheck,
  FileText,
  Headset,
  QrCode,
  RefreshCw,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { FeatureIllustrations } from "./feature-illustrations";
import { GradientFrame } from "./gradient-frame";
import { IconContainer, type IconTone } from "./icon-container";
import { useIsMediumUp, useReducedMotion } from "./use-media-query";
import {
  getFeatureBarTransform,
  getStageFromProgress,
  getTargetScrollYForStage,
  getTrackScrollProgress,
} from "./what-it-does-progress";
import styles from "./welcome.module.css";

interface FeatureItem {
  id: string;
  panelId: string;
  title: string;
  line: string;
  icon: LucideIcon;
  tone: IconTone;
}

const FEATURE_ITEMS: readonly FeatureItem[] = [
  {
    id: "records",
    panelId: "feature-panel-records",
    title: "Answers from your gym",
    line: "Get answers from information your gym keeps up to date, with the source and the date it was last confirmed.",
    icon: FileText,
    tone: "primary",
  },
  {
    id: "attendance",
    panelId: "feature-panel-attendance",
    title: "Your attendance",
    line: "See how many days you trained this month, without asking the desk.",
    icon: CalendarCheck,
    tone: "secondary",
  },
  {
    id: "checkin",
    panelId: "feature-panel-checkin",
    title: "Simple check-in",
    line: "Check in with the daily code shown at your gym.",
    icon: QrCode,
    tone: "tertiary",
  },
  {
    id: "renew",
    panelId: "feature-panel-renew",
    title: "Renew from your phone",
    line: "A confirmed renewal extends your membership straight away, with a receipt.",
    icon: RefreshCw,
    tone: "primary",
  },
  {
    id: "handoff",
    panelId: "feature-panel-handoff",
    title: "A real person when needed",
    line: "When your gym has no answer on file, Clufit says so and opens WhatsApp to a named member of the gym's team.",
    icon: Headset,
    tone: "secondary",
  },
  {
    id: "approval",
    panelId: "feature-panel-approval",
    title: "Only approved answers",
    line: "Answers come only from what your gym has approved, and you can report any answer that looks wrong.",
    icon: ShieldCheck,
    tone: "tertiary",
  },
];

export function WhatItDoesSection() {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLSpanElement | null>(null);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const activeIndexRef = useRef(0);
  const latestProgressRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const programmaticTargetYRef = useRef<number | null>(null);

  const isDesktop = useIsMediumUp();
  const prefersReducedMotion = useReducedMotion();

  const [activeIndex, setActiveIndex] = useState(0);

  const getFillValue = useCallback(
    (stageProgress: number) =>
      !isDesktop || prefersReducedMotion
        ? 1
        : Number.isNaN(stageProgress)
          ? 0
          : Math.max(0, Math.min(1, stageProgress)),
    [isDesktop, prefersReducedMotion]
  );

  const syncBarPosition = useCallback(
    (progressOverride?: number) => {
      if (typeof progressOverride === "number") {
        latestProgressRef.current = progressOverride;
      }

      const railEl = railRef.current;
      const listEl = listRef.current;
      const activeRowEl = rowRefs.current[activeIndexRef.current];
      if (!railEl || !listEl || !activeRowEl || typeof window === "undefined") {
        return;
      }

      const listRect = listEl.getBoundingClientRect();
      const rowRect = activeRowEl.getBoundingClientRect();
      if (listRect.height <= 0 || rowRect.height <= 0) {
        return;
      }

      const dividerHeight =
        activeIndexRef.current > 0
          ? Number.parseFloat(
              window.getComputedStyle(activeRowEl).borderTopWidth
            ) || 0
          : 0;

      const bar = getFeatureBarTransform({
        rowIndex: activeIndexRef.current,
        rowCount: FEATURE_ITEMS.length,
        rowTop: rowRect.top - listRect.top,
        rowHeight: rowRect.height,
        listHeight: listRect.height,
        dividerHeight,
        stageProgress: latestProgressRef.current,
        isDesktop,
        prefersReducedMotion,
      });

      railEl.style.setProperty("--bar-top", `${bar.startPx}px`);
      railEl.style.setProperty("--bar-window-scale", String(bar.windowScaleY));
      railEl.style.setProperty("--bar-fill-scale", String(bar.fillScaleY));
      railEl.setAttribute("data-measured", "true");
    },
    [isDesktop, prefersReducedMotion]
  );

  const syncProgressIndicator = useCallback(
    (stageProgress: number) => {
      latestProgressRef.current = stageProgress;
      const railEl = railRef.current;
      if (!railEl) {
        return;
      }
      railEl.style.setProperty(
        "--bar-fill-scale",
        String(getFillValue(stageProgress))
      );
    },
    [getFillValue]
  );

  useEffect(() => {
    activeIndexRef.current = activeIndex;
    syncBarPosition();
  }, [activeIndex, isDesktop, prefersReducedMotion, syncBarPosition]);

  useEffect(() => {
    let cancelled = false;
    const handleMeasure = () => {
      if (!cancelled) {
        syncBarPosition();
      }
    };

    handleMeasure();
    window.addEventListener("resize", handleMeasure);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof window.ResizeObserver === "function") {
      resizeObserver = new window.ResizeObserver(handleMeasure);
      if (listRef.current) {
        resizeObserver.observe(listRef.current);
      }
      for (const rowEl of rowRefs.current) {
        if (rowEl) {
          resizeObserver.observe(rowEl);
        }
      }
    }

    const fontSet = document.fonts;
    if (fontSet) {
      fontSet.ready?.then(handleMeasure).catch(() => {});
      fontSet.addEventListener?.("loadingdone", handleMeasure);
    }

    return () => {
      cancelled = true;
      window.removeEventListener("resize", handleMeasure);
      resizeObserver?.disconnect();
      fontSet?.removeEventListener?.("loadingdone", handleMeasure);
    };
  }, [syncBarPosition]);

  useEffect(() => {
    if (!isDesktop) {
      programmaticTargetYRef.current = null;
      syncProgressIndicator(1);
      syncBarPosition(1);
      return;
    }

    let isNearViewport = true;

    const updateFromScroll = () => {
      rafIdRef.current = null;
      const trackEl = trackRef.current;
      const stickyEl = stickyRef.current;
      if (!trackEl || !stickyEl || !isNearViewport) {
        return;
      }

      if (programmaticTargetYRef.current !== null) {
        if (Math.abs(window.scrollY - programmaticTargetYRef.current) <= 4) {
          programmaticTargetYRef.current = null;
        } else {
          return;
        }
      }

      const trackRect = trackEl.getBoundingClientRect();
      const stickyHeight = stickyEl.offsetHeight;
      const progress = getTrackScrollProgress(
        trackRect.top,
        trackRect.height,
        stickyHeight
      );
      const next = getStageFromProgress(progress, FEATURE_ITEMS.length);

      if (next.activeIndex !== activeIndexRef.current) {
        activeIndexRef.current = next.activeIndex;
        latestProgressRef.current = next.stageProgress;
        setActiveIndex(next.activeIndex);
      }

      syncProgressIndicator(next.stageProgress);
    };

    const scheduleUpdate = () => {
      if (
        rafIdRef.current !== null ||
        typeof window.requestAnimationFrame !== "function"
      ) {
        return;
      }
      let ranSynchronously = false;
      const id = window.requestAnimationFrame(() => {
        ranSynchronously = true;
        rafIdRef.current = null;
        updateFromScroll();
      });
      if (!ranSynchronously) {
        rafIdRef.current = id;
      }
    };

    const clearProgrammaticLock = () => {
      programmaticTargetYRef.current = null;
    };

    let intersectionObserver: IntersectionObserver | null = null;
    if (
      trackRef.current &&
      typeof window.IntersectionObserver === "function"
    ) {
      intersectionObserver = new window.IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) {
            return;
          }
          isNearViewport = entry.isIntersecting;
          if (isNearViewport) {
            scheduleUpdate();
          }
        },
        { rootMargin: "200px 0px" }
      );
      intersectionObserver.observe(trackRef.current);
    }

    syncProgressIndicator(prefersReducedMotion ? 1 : 0);
    scheduleUpdate();

    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("wheel", clearProgrammaticLock, { passive: true });
    window.addEventListener("touchstart", clearProgrammaticLock, {
      passive: true,
    });

    return () => {
      if (
        rafIdRef.current !== null &&
        typeof window.cancelAnimationFrame === "function"
      ) {
        window.cancelAnimationFrame(rafIdRef.current);
      }
      rafIdRef.current = null;
      intersectionObserver?.disconnect();
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("wheel", clearProgrammaticLock);
      window.removeEventListener("touchstart", clearProgrammaticLock);
    };
  }, [isDesktop, prefersReducedMotion, syncBarPosition, syncProgressIndicator]);

  function handleRowClick(index: number) {
    activeIndexRef.current = index;
    latestProgressRef.current = !isDesktop
      ? 1
      : prefersReducedMotion
        ? 1
        : index === 0
          ? 0
          : 0.05;
    setActiveIndex(index);

    if (!isDesktop) {
      syncProgressIndicator(1);
      return;
    }

    syncProgressIndicator(latestProgressRef.current);

    const trackEl = trackRef.current;
    const stickyEl = stickyRef.current;
    if (!trackEl || !stickyEl || typeof window.scrollTo !== "function") {
      return;
    }

    const trackRect = trackEl.getBoundingClientRect();
    const trackDocumentTop = window.scrollY + trackRect.top;
    const targetY = getTargetScrollYForStage(
      trackDocumentTop,
      trackRect.height,
      stickyEl.offsetHeight,
      index,
      FEATURE_ITEMS.length
    );

    if (!prefersReducedMotion) {
      programmaticTargetYRef.current = targetY;
    }

    window.scrollTo({
      top: targetY,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  }

  const illustrationIndex = isDesktop ? activeIndex : 0;

  return (
    <section
      id="what-it-does"
      className={styles.whatItDoesSection}
      aria-labelledby="what-it-does-heading"
      data-reduced-motion={prefersReducedMotion ? "true" : "false"}
    >
      <div className={styles.container}>
        <div className={styles.sectionHeader}>
          <h2 id="what-it-does-heading" className={styles.sectionHeadline}>
            What you can do with Clufit.
          </h2>
          <p className={styles.sectionSubcopy}>
            Everything below runs on your phone, so the desk stays free for what
            only people can do.
          </p>
        </div>

        <div
          ref={trackRef}
          className={styles.whatItDoesTrack}
          data-mode={isDesktop ? "desktop-scroll" : "mobile-accordion"}
        >
          <div ref={stickyRef} className={styles.whatItDoesSticky}>
            <div className={styles.whatItDoesGrid}>
              <div className={styles.whatItDoesFrameWrap}>
                <GradientFrame variant="wide">
                  <FeatureIllustrations
                    activeIndex={illustrationIndex}
                    reducedMotion={prefersReducedMotion}
                  />
                </GradientFrame>
              </div>

              <div ref={listRef} className={styles.featureList}>
                <span
                  ref={railRef}
                  className={styles.featureListRail}
                  aria-hidden="true"
                  data-measured="false"
                >
                  <span className={styles.featureBarWindow}>
                    <span className={styles.featureBarFill} />
                  </span>
                </span>
                {FEATURE_ITEMS.map((item, index) => {
                  const isActive = index === activeIndex;
                  return (
                    <button
                      key={item.id}
                      ref={(node) => {
                        rowRefs.current[index] = node;
                      }}
                      type="button"
                      className={
                        isActive
                          ? `${styles.featureRow} ${styles.featureRowActive}`
                          : styles.featureRow
                      }
                      aria-expanded={isActive}
                      aria-controls={item.panelId}
                      data-feature-id={item.id}
                      onClick={() => handleRowClick(index)}
                    >
                      <span className={styles.featureRowContent}>
                        <span className={styles.featureRowTitle}>
                          {item.title}
                        </span>
                        {isActive ? (
                          <span className={styles.featureRowLine}>
                            {item.line}
                          </span>
                        ) : null}
                      </span>

                      <IconContainer icon={item.icon} tone={item.tone} />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
