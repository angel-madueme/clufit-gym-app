"use client";

import Link from "next/link";
import {
  type MouseEvent,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { legalCopy } from "@/content/legal-copy";
import type { LegalDocument } from "@/content/legal-copy";
import { ButtonHoverContent } from "./button-hover-content";
import { CheckinPreview } from "./checkin-preview";
import { ClosingCtaSection } from "./closing-cta-section";
import { DotGrid } from "./dot-grid";
import { GradientFrame } from "./gradient-frame";
import { HeroPreview } from "./hero-preview";
import { ProblemSection } from "./problem-section";
import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";
import legalStyles from "./legal.module.css";
import { WhatItDoesSection } from "./what-it-does-section";
import styles from "./welcome.module.css";

type LegalViewKey = keyof typeof legalCopy;

const MARKETING_TITLE = "Clufit | Gym Membership, Answered Anytime";

function LegalView({
  document,
  titleRef,
}: {
  document: LegalDocument;
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <article className={legalStyles.legalView}>
      <h1 ref={titleRef} className={styles.sectionHeadline} tabIndex={-1}>
        {document.title}
      </h1>
      <div className={legalStyles.legalContent}>
        <p className={`${styles.sampleBadge} ${legalStyles.updated}`}>
          {document.updated}
        </p>
        {document.sections.map((section) => (
          <section key={section.heading} className={legalStyles.section}>
            <h2>{section.heading}</h2>
            {section.blocks.map((block, index) => block.type === "paragraph" ? (
              <p key={index}>{block.text}</p>
            ) : (
              <ul key={index}>
                {block.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            ))}
          </section>
        ))}
      </div>
    </article>
  );
}

function readLegalView(hash: string): LegalViewKey | null {
  if (hash === "#privacy-policy") return "privacy";
  if (hash === "#terms-of-service") return "terms";
  return null;
}

export function WelcomePageContent() {
  const [legalView, setLegalView] = useState<LegalViewKey | null>(null);
  const legalTitleRef = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const syncFromHash = () => setLegalView(readLegalView(window.location.hash));
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  useLayoutEffect(() => {
    if (!legalView) {
      document.title = MARKETING_TITLE;
      return;
    }

    document.title = `${legalCopy[legalView].title} | Clufit`;
    window.scrollTo(0, 0);
    legalTitleRef.current?.focus({ preventScroll: true });
  }, [legalView]);

  const returnToMarketing = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      if (
        event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey
      ) {
        return;
      }
      event.preventDefault();
      window.history.pushState(null, "", "/");
      setLegalView(null);
      window.scrollTo(0, 0);
    },
    []
  );

  return (
    <div className={styles.shell}>
      <SiteHeader
        legalView={legalView !== null}
        onLegalHome={returnToMarketing}
      />

      {legalView ? (
        <main className={`${styles.container} ${legalStyles.viewMain}`}>
          <LegalView
            document={legalCopy[legalView]}
            titleRef={legalTitleRef}
          />
        </main>
      ) : (
      <main>
        <section className={styles.hero}>
          <div className={`${styles.container} ${styles.heroStack}`}>
            <div className={styles.heroHeader} data-dot-grid-host="true">
              <DotGrid />

              <div className={styles.heroCopy}>
                <div className={styles.heroTextGroup}>
                  <h1 className={styles.headline}>
                    <span className={styles.headlineLine}>Your gym.</span>{" "}
                    <span className={styles.headlineLine}>
                      Your membership.
                    </span>{" "}
                    <span className={styles.headlineLine}>Your records.</span>
                  </h1>
                  <p className={styles.subcopy}>
                    Get reliable answers from your gym&apos;s records, check in,
                    track your visits, and renew your membership without waiting
                    in line
                  </p>
                </div>

                <div className={styles.heroActions}>
                  <Link
                    href="/auth#sign-up"
                    className={`${styles.buttonPrimary} ${styles.buttonHover}`}
                  >
                    <ButtonHoverContent>Get Started</ButtonHoverContent>
                  </Link>
                </div>
              </div>
            </div>

            <div className={styles.framesGrid}>
              <GradientFrame variant="wide">
                <HeroPreview />
              </GradientFrame>

              <GradientFrame variant="narrow">
                <CheckinPreview />
              </GradientFrame>
            </div>
          </div>
        </section>

        <ProblemSection />

        <WhatItDoesSection />

        <ClosingCtaSection />
      </main>
      )}
      <SiteFooter
        legalView={legalView !== null}
        onLegalHome={returnToMarketing}
      />
    </div>
  );
}
