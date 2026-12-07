import Link from "next/link";
import { CheckinPreview } from "./checkin-preview";
import { DotGrid } from "./dot-grid";
import { GradientFrame } from "./gradient-frame";
import { HeroPreview } from "./hero-preview";
import { ProblemSection } from "./problem-section";
import { SiteHeader } from "./site-header";
import { WhatItDoesSection } from "./what-it-does-section";
import styles from "./welcome.module.css";

export function WelcomePageContent() {
  return (
    <div className={styles.shell}>
      <SiteHeader />

      <main>
        <section className={styles.hero}>
          <div className={`${styles.container} ${styles.heroStack}`}>
            <div className={styles.heroHeader} data-dot-grid-host="true">
              <DotGrid />

              <div className={styles.heroCopy}>
                <h1 className={styles.headline}>
                  <span className={styles.headlineLine}>Your gym.</span>{" "}
                  <span className={styles.headlineLine}>Your membership.</span>{" "}
                  <span className={styles.headlineLine}>Your records.</span>
                </h1>
                <p className={styles.subcopy}>
                  Get reliable answers from your gym&apos;s records, check in,
                  track your visits, and renew your membership without waiting
                  in line
                </p>

                <div className={styles.heroActionsColumn}>
                  <div className={styles.heroActions}>
                    <Link href="/activate" className={styles.buttonPrimary}>
                      Get Started
                    </Link>
                  </div>
                  <p className={styles.heroNote}>
                    No activation code yet? Ask at your gym&apos;s front desk
                  </p>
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
      </main>
    </div>
  );
}
