"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import { useReducedMotion } from "./use-media-query";
import styles from "./welcome.module.css";

interface PreviewView {
  id: string;
  question: string;
  answer: string;
  meta?: string;
  handoffLabel?: string;
}

const PREVIEW_VIEWS: readonly PreviewView[] = [
  {
    id: "saturday-class",
    question: "What time is the Saturday class?",
    answer: "Saturday class starts at 08:00.",
    meta: "Last confirmed 15 Jan 2026",
  },
  {
    id: "days-trained",
    question: "Days I trained this month",
    answer: "12 days this month.",
  },
  {
    id: "refund-request",
    question: "Can I get a refund?",
    answer:
      "Refunds, waivers, discounts and cancellations are decided by the gym. Please ask Amaka.",
    handoffLabel: "Send this to Amaka.",
  },
];

const CYCLE_INTERVAL_MS = 6000;

export function HeroPreview() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isStoppedByUser, setIsStoppedByUser] = useState(false);
  const [isInView, setIsInView] = useState(true);

  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const element = containerRef.current;
    if (
      !element ||
      typeof window === "undefined" ||
      typeof window.IntersectionObserver !== "function"
    ) {
      return;
    }

    const observer = new window.IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInView(entry.isIntersecting);
        }
      },
      { threshold: 0.2 }
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (prefersReducedMotion || isStoppedByUser || !isInView) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % PREVIEW_VIEWS.length);
    }, CYCLE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isInView, isStoppedByUser, prefersReducedMotion]);

  const displayedIndex = prefersReducedMotion ? 0 : activeIndex;
  const activeView = PREVIEW_VIEWS[displayedIndex] ?? PREVIEW_VIEWS[0];

  function handleChipClick(index: number) {
    setIsStoppedByUser(true);
    setActiveIndex(index);
  }

  return (
    <div
      ref={containerRef}
      className={styles.previewWrap}
      data-in-view={isInView ? "true" : "false"}
    >
      <div className={styles.phoneFrame}>
        <div className={styles.phoneHeader}>
          <span className={styles.phoneBrand}>Clufit</span>
          <span className={styles.sampleBadge}>Sample</span>
        </div>

        <div className={styles.chipList}>
          {PREVIEW_VIEWS.map((view, index) => {
            const isActive = index === displayedIndex;
            return (
              <button
                key={view.id}
                type="button"
                aria-pressed={isActive}
                className={
                  isActive
                    ? `${styles.chipButton} ${styles.chipButtonActive}`
                    : styles.chipButton
                }
                onClick={() => handleChipClick(index)}
              >
                {view.question}
              </button>
            );
          })}
        </div>

        <div className={styles.askBar}>
          <span key={`query-${activeView.id}`} className={styles.askBarText}>
            {activeView.question}
          </span>
        </div>

        <div key={`answer-${activeView.id}`} className={styles.answerCard}>
          <p className={styles.answerText}>{activeView.answer}</p>
          {activeView.meta ? (
            <p className={styles.answerMeta}>{activeView.meta}</p>
          ) : null}
          {activeView.handoffLabel ? (
            <button type="button" className={styles.handoffButton}>
              <MessageCircle className={styles.icon} aria-hidden="true" />
              <span>{activeView.handoffLabel}</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
