import Link from "next/link";
import type { MouseEvent } from "react";
import styles from "./welcome.module.css";

export function SiteWordmark({
  onClick,
}: {
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <Link href="/" className={styles.wordmark} aria-label="Clufit" onClick={onClick}>
      Clufit
    </Link>
  );
}
