import type { ReactNode } from "react";
import styles from "./welcome.module.css";

interface GradientFrameProps {
  variant?: "wide" | "narrow";
  children: ReactNode;
}

export function GradientFrame({
  variant = "wide",
  children,
}: GradientFrameProps) {
  const variantClass =
    variant === "narrow"
      ? styles.gradientFrameNarrow
      : styles.gradientFrameWide;

  return (
    <div
      className={`${styles.gradientFrame} ${variantClass}`}
      data-frame={variant}
    >
      {children}
    </div>
  );
}
