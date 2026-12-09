"use client";

import { useState } from "react";
import { formatClufitDate, formatClufitTime } from "./format-date";
import styles from "./home-screen.module.css";

export type HomeStatusState = "success" | "empty" | "error";

export interface HomeSuggestedQuestion {
  id: string;
  text: string;
  intent:
    | "SHARED_QUESTION"
    | "PRIVATE_ATTENDANCE"
    | "PRIVATE_BALANCE"
    | "PRIVATE_MEMBERSHIP";
}

export interface HomeStatusData {
  state: HomeStatusState;
  tier: "Basic" | "Premium";
  expiryDateIso: string;
  daysTrainedThisMonth: number;
  isOfflineCached?: boolean;
  lastUpdatedIso?: string;
  suggestedQuestions: readonly HomeSuggestedQuestion[];
}

interface HomeScreenProps {
  data: HomeStatusData;
}

export function HomeScreen({ data }: HomeScreenProps) {
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(
    null
  );

  if (data.state === "error") {
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <h1 className={styles.heading}>[copy needed: home page heading]</h1>
        </header>
        <section className={styles.errorCard} role="alert">
          <p className={styles.cardBody}>I cannot read your records right now</p>
        </section>
      </main>
    );
  }

  const formattedExpiry = formatClufitDate(data.expiryDateIso);
  const showEmptyAttendance =
    data.state === "empty" || data.daysTrainedThisMonth === 0;
  const showLastUpdated = Boolean(data.isOfflineCached && data.lastUpdatedIso);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.heading}>[copy needed: home page heading]</h1>
        {showLastUpdated && data.lastUpdatedIso ? (
          <p className={styles.meta}>
            Last updated {formatClufitTime(data.lastUpdatedIso)}
          </p>
        ) : null}
      </header>

      <section className={styles.statusStack}>
        <article
          className={styles.card}
          aria-labelledby="membership-status-label"
        >
          <p id="membership-status-label" className={styles.cardLabel}>
            [copy needed: membership status label]
          </p>
          <p className={styles.cardBody}>
            Your tier is {data.tier}. Your membership runs to {formattedExpiry}.
          </p>
        </article>

        <article className={styles.card} aria-labelledby="days-trained-label">
          <p id="days-trained-label" className={styles.cardLabel}>
            [copy needed: days trained label]
          </p>
          {showEmptyAttendance ? (
            <p className={styles.cardBody}>0 days this month.</p>
          ) : (
            <div className={styles.countRow}>
              <span className={styles.countFigure}>
                {data.daysTrainedThisMonth}
              </span>
              <span className={styles.cardBody}>
                [copy needed: days trained unit]
              </span>
            </div>
          )}
        </article>
      </section>

      <section
        className={styles.questionsSection}
        aria-labelledby="suggested-questions-heading"
      >
        <h2 id="suggested-questions-heading" className={styles.sectionHeading}>
          [copy needed: suggested questions heading]
        </h2>
        <div
          className={styles.questionList}
          role="group"
          aria-labelledby="suggested-questions-heading"
        >
          {data.suggestedQuestions.map((question) => (
            <button
              key={question.id}
              type="button"
              className={styles.questionButton}
              aria-pressed={selectedQuestionId === question.id}
              onClick={() => setSelectedQuestionId(question.id)}
            >
              {question.text}
            </button>
          ))}
        </div>
        {selectedQuestionId ? (
          <p className={styles.questionNotice} role="status">
            [copy needed: tapped question response]
          </p>
        ) : null}
      </section>
    </main>
  );
}
