import type { ReactNode } from "react";
import styles from "./welcome.module.css";

export function ButtonHoverContent({ children }: { children: ReactNode }) {
  return (
    <>
      <span className={styles.buttonLabel}>{children}</span>
      <span className={styles.buttonFill} aria-hidden="true">
        <span className={styles.buttonFillLabel}>{children}</span>
      </span>
    </>
  );
}
