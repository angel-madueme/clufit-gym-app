"use client";

import Link from "next/link";
import { useState } from "react";
import { ButtonHoverContent } from "./button-hover-content";
import { DotGrid } from "./dot-grid";
import styles from "./welcome.module.css";

export function ClosingCtaSection() {
  const [isTapActive, setIsTapActive] = useState(false);

  return (
    <section
      className={styles.closingCtaSection}
      aria-labelledby="closing-cta-heading"
    >
      <div className={styles.container}>
        <div
          className={styles.closingCtaCard}
          data-dot-grid-host="true"
          data-dot-grid-active={isTapActive ? "true" : "false"}
          onPointerDown={() => setIsTapActive(true)}
          onPointerUp={() => setIsTapActive(false)}
          onPointerCancel={() => setIsTapActive(false)}
          onPointerLeave={() => setIsTapActive(false)}
        >
          <DotGrid
            corner="top-right"
            colorVar="--color-brand-white"
            useLayerOpacity
            className={`${styles.closingCtaDotGrid} ${styles.closingCtaDotGridTopRight}`}
          />
          <DotGrid
            corner="bottom-left"
            colorVar="--color-brand-white"
            useLayerOpacity
            className={`${styles.closingCtaDotGrid} ${styles.closingCtaDotGridBottomLeft}`}
          />

          <div className={styles.closingCtaContent}>
            <div className={styles.closingCtaTextGroup}>
              <h2 id="closing-cta-heading" className={styles.closingCtaHeadline}>
                Make your next visit easier.
              </h2>
              <p className={styles.closingCtaBody}>
                Spend more time training and less time sorting out your
                membership.
              </p>
            </div>

            <Link
              href="/auth#sign-up"
              className={`${styles.closingCtaButton} ${styles.buttonHover}`}
            >
              <ButtonHoverContent>Get Started</ButtonHoverContent>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
