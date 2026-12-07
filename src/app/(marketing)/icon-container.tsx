import type { LucideIcon } from "lucide-react";
import styles from "./welcome.module.css";

export type IconTone = "primary" | "secondary" | "tertiary";

interface IconContainerProps {
  icon: LucideIcon;
  tone: IconTone;
}

const TONE_CLASS_MAP: Record<IconTone, string> = {
  primary: styles.iconContainerPrimary,
  secondary: styles.iconContainerSecondary,
  tertiary: styles.iconContainerTertiary,
};

export function IconContainer({ icon: Icon, tone }: IconContainerProps) {
  return (
    <span
      className={`${styles.iconContainer} ${TONE_CLASS_MAP[tone]}`}
      data-icon-container={tone}
      aria-hidden="true"
    >
      <Icon className={styles.iconContainerSvg} />
    </span>
  );
}
