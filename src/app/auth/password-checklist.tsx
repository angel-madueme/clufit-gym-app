"use client";

import { Check, Circle } from "lucide-react";
import { authCopy } from "@/content/auth-copy";
import { evaluatePasswordRules } from "./validation";
import styles from "./password-checklist.module.css";
import sharedStyles from "./auth.module.css";

interface ChecklistRuleItem {
  key: "minLength" | "uppercase" | "lowercase" | "number" | "symbol";
  label: string;
}

const CHECKLIST_RULES: readonly ChecklistRuleItem[] = [
  { key: "minLength", label: authCopy.passwordChecklist.items.minLength },
  { key: "uppercase", label: authCopy.passwordChecklist.items.uppercase },
  { key: "lowercase", label: authCopy.passwordChecklist.items.lowercase },
  { key: "number", label: authCopy.passwordChecklist.items.number },
  { key: "symbol", label: authCopy.passwordChecklist.items.symbol },
];

export function formatPasswordChecklistAnnouncement(password: string): string {
  const status = evaluatePasswordRules(password);
  const summary = CHECKLIST_RULES.map((rule) => {
    const prefix = status[rule.key]
      ? authCopy.passwordChecklist.metPrefix
      : authCopy.passwordChecklist.unmetPrefix;
    return `${prefix} ${rule.label}`;
  }).join(", ");
  return `${authCopy.passwordChecklist.heading} ${summary}`;
}

interface PasswordChecklistProps {
  id: string;
  password: string;
  showErrors: boolean;
  announcement: string;
  announcementId: string;
}

export function PasswordChecklist({
  id,
  password,
  showErrors,
  announcement,
  announcementId,
}: PasswordChecklistProps) {
  const status = evaluatePasswordRules(password);
  const headingId = `${id}-heading`;

  return (
    <div id={id} className={styles.checklist}>
      <p id={headingId} className={styles.heading}>
        {authCopy.passwordChecklist.heading}
      </p>
      <ul className={styles.list} aria-labelledby={headingId}>
        {CHECKLIST_RULES.map((rule) => {
          const met = status[rule.key];
          const stateClass = met
            ? styles.itemMet
            : showErrors
              ? styles.itemError
              : styles.itemNeutral;

          return (
            <li key={rule.key} className={`${styles.item} ${stateClass}`}>
              <span className={styles.iconSlot} aria-hidden="true">
                {met ? (
                  <Check className={styles.icon} />
                ) : (
                  <Circle className={styles.icon} />
                )}
              </span>
              <span className={sharedStyles.assistiveText}>
                {met
                  ? authCopy.passwordChecklist.metPrefix
                  : authCopy.passwordChecklist.unmetPrefix}{" "}
              </span>
              <span>{rule.label}</span>
            </li>
          );
        })}
      </ul>
      <span
        id={announcementId}
        className={sharedStyles.assistiveText}
        aria-live="polite"
        aria-atomic="true"
      >
        {announcement}
      </span>
    </div>
  );
}
