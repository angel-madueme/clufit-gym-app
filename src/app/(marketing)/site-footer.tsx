import Link from "next/link";
import type { MouseEvent } from "react";
import { legalCopy } from "@/content/legal-copy";
import shared from "./welcome.module.css";
import styles from "./legal.module.css";

export function SiteFooter({
  legalView = false,
  onLegalHome,
}: {
  legalView?: boolean;
  onLegalHome?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <footer className={styles.footer}>
      <div className={`${shared.container} ${styles.footerInner}`}>
        {legalView ? (
          <Link href="/" className={shared.wordmark} onClick={onLegalHome}>Clufit</Link>
        ) : (
          <Link href="/" className={shared.wordmark}>Clufit</Link>
        )}
        <nav aria-label="Legal information" className={styles.footerLinks}>
          <a className={`${shared.navLink} ${styles.textLink}`} href="#privacy-policy">{legalCopy.privacy.title}</a>
          <a className={`${shared.navLink} ${styles.textLink}`} href="#terms-of-service">{legalCopy.terms.title}</a>
        </nav>
      </div>
    </footer>
  );
}
