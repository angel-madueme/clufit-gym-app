"use client";

import { Check, MessageCircle } from "lucide-react";
import styles from "./welcome.module.css";

interface FeatureIllustrationsProps {
  activeIndex: number;
  reducedMotion: boolean;
}

const CHECKIN_DOTS = Array.from({ length: 12 }, (_, index) => index);
const CHECKIN_CODE_DIGITS = ["4", "8", "2", "9"] as const;

export function FeatureIllustrations({
  activeIndex,
  reducedMotion,
}: FeatureIllustrationsProps) {
  return (
    <div
      className={styles.illustrationStage}
      data-reduced-motion={reducedMotion ? "true" : "false"}
    >
      {/* 1. Answers from your records */}
      <div
        id="feature-panel-records"
        className={
          activeIndex === 0
            ? `${styles.illustrationPanel} ${styles.illustrationPanelActive}`
            : styles.illustrationPanel
        }
        data-illustration="records"
        data-active={activeIndex === 0 ? "true" : "false"}
        aria-hidden={activeIndex !== 0}
      >
        <div className={styles.glassCard}>
          <div className={styles.glassCardHeader}>
            <span className={styles.sampleBadge}>Sample</span>
          </div>
          <div className={styles.askBar}>
            What time is the Saturday class?
          </div>
          <div className={styles.glassInnerBox}>
            <p className={styles.answerText}>Saturday class starts at 08:00.</p>
            <p className={styles.answerMeta}>Last confirmed 15 Jan 2026</p>
          </div>
        </div>
      </div>

      {/* 2. Personal attendance */}
      <div
        id="feature-panel-attendance"
        className={
          activeIndex === 1
            ? `${styles.illustrationPanel} ${styles.illustrationPanelActive}`
            : styles.illustrationPanel
        }
        data-illustration="attendance"
        data-active={activeIndex === 1 ? "true" : "false"}
        aria-hidden={activeIndex !== 1}
      >
        <div className={styles.glassCard}>
          <div className={styles.glassCardHeader}>
            <span className={styles.sampleBadge}>Sample</span>
          </div>
          <p className={styles.narrowCardStat}>12 days this month.</p>
          <div className={styles.checkinDots} aria-hidden="true">
            {CHECKIN_DOTS.map((dotIndex) => (
              <span key={dotIndex} className={styles.checkinDotTrack}>
                <span className={styles.checkinDotFill} />
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Simple check-in */}
      <div
        id="feature-panel-checkin"
        className={
          activeIndex === 2
            ? `${styles.illustrationPanel} ${styles.illustrationPanelActive}`
            : styles.illustrationPanel
        }
        data-illustration="checkin"
        data-active={activeIndex === 2 ? "true" : "false"}
        aria-hidden={activeIndex !== 2}
      >
        <div className={styles.glassCard}>
          <div className={styles.glassCardHeader}>
            <span className={styles.sampleBadge}>Sample</span>
          </div>
          <div className={styles.codeEntryRow}>
            <div className={styles.codeDigitsGroup}>
              {CHECKIN_CODE_DIGITS.map((digit, index) => (
                <span key={index} className={styles.codeDigitSlot}>
                  <span className={styles.codeDigitValue}>{digit}</span>
                </span>
              ))}
            </div>
            <span className={styles.codeCheckBadge} aria-hidden="true">
              <Check className={styles.codeCheckIcon} />
            </span>
          </div>
        </div>
      </div>

      {/* 4. Renew from the phone */}
      <div
        id="feature-panel-renew"
        className={
          activeIndex === 3
            ? `${styles.illustrationPanel} ${styles.illustrationPanelActive}`
            : styles.illustrationPanel
        }
        data-illustration="renew"
        data-active={activeIndex === 3 ? "true" : "false"}
        aria-hidden={activeIndex !== 3}
      >
        <div className={styles.glassCard}>
          <div className={styles.glassCardHeader}>
            <span className={styles.sampleBadge}>Sample</span>
          </div>
          <div className={styles.statusPillMorph}>
            <span className={styles.statusPillPending}>Pending</span>
            <span className={styles.statusPillActive}>Active</span>
          </div>
          <div className={styles.receiptRow}>
            <span className={styles.receiptLabel}>Receipt</span>
            <span className={styles.placeholderBarsInline} aria-hidden="true">
              <span className={styles.placeholderBarShort} />
              <span className={styles.placeholderBarMedium} />
            </span>
          </div>
        </div>
      </div>

      {/* 5. A real person when needed */}
      <div
        id="feature-panel-handoff"
        className={
          activeIndex === 4
            ? `${styles.illustrationPanel} ${styles.illustrationPanelActive}`
            : styles.illustrationPanel
        }
        data-illustration="handoff"
        data-active={activeIndex === 4 ? "true" : "false"}
        aria-hidden={activeIndex !== 4}
      >
        <div className={styles.glassCard}>
          <div className={styles.glassCardHeader}>
            <span className={styles.sampleBadge}>Sample</span>
          </div>
          <div className={styles.glassInnerBox}>
            <p className={styles.answerText}>
              Refunds, waivers, discounts and cancellations are decided by the
              gym. Please ask Amaka.
            </p>
            <button
              type="button"
              className={styles.handoffButton}
              tabIndex={activeIndex === 4 ? 0 : -1}
            >
              <MessageCircle className={styles.icon} aria-hidden="true" />
              <span>Send this to Amaka.</span>
            </button>
          </div>
        </div>
      </div>

      {/* 6. Only approved answers */}
      <div
        id="feature-panel-approval"
        className={
          activeIndex === 5
            ? `${styles.illustrationPanel} ${styles.illustrationPanelActive}`
            : styles.illustrationPanel
        }
        data-illustration="approval"
        data-active={activeIndex === 5 ? "true" : "false"}
        aria-hidden={activeIndex !== 5}
      >
        <div className={styles.glassCard}>
          <div className={styles.approvalHeaderRow}>
            <span className={styles.approvedTag}>Approved</span>
            <span className={styles.sampleBadge}>Sample</span>
          </div>
          <div className={styles.glassInnerBox}>
            <div className={styles.placeholderBodyStack} aria-hidden="true">
              <span className={styles.placeholderBarFull} />
              <span className={styles.placeholderBarLong} />
              <span className={styles.placeholderBarMedium} />
            </div>
            <button
              type="button"
              className={styles.wrongControl}
              tabIndex={activeIndex === 5 ? 0 : -1}
            >
              This is wrong
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
