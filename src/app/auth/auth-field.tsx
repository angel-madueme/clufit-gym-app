"use client";

import type {
  ComponentType,
  FocusEvent,
  InputHTMLAttributes,
  Ref,
  SVGProps,
  ReactNode,
} from "react";
import { useState } from "react";
import { CircleAlert, Eye, EyeOff } from "lucide-react";
import { authCopy } from "@/content/auth-copy";
import type { AuthFieldName } from "./validation";
import styles from "./auth-field.module.css";
import sharedStyles from "./auth.module.css";

interface AuthFieldProps {
  name: AuthFieldName;
  label: string;
  labelAction?: ReactNode;
  placeholder: string;
  value: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  autoComplete: InputHTMLAttributes<HTMLInputElement>["autoComplete"];
  error?: string;
  hasExternalError?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  getValidationError: () => string | undefined;
  hint?: string;
  belowInput?: ReactNode;
  describedByIds?: readonly string[];
  spellCheck?: boolean;
  inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  maxLength?: number;
  type?: string;
  required?: boolean;
  onChange: (value: string) => void;
  onFocus?: () => void;
  onBlur: (event: FocusEvent<HTMLInputElement>) => void;
  passwordVisible?: boolean;
  onTogglePassword?: () => void;
}

export function AuthField({
  name,
  label,
  labelAction,
  placeholder,
  value,
  icon: Icon,
  autoComplete,
  error,
  hasExternalError = false,
  inputRef,
  getValidationError,
  hint,
  belowInput,
  describedByIds,
  spellCheck,
  inputMode,
  maxLength,
  type = "text",
  required = true,
  onChange,
  onFocus,
  onBlur,
  passwordVisible,
  onTogglePassword,
}: AuthFieldProps) {
  const [announcement, setAnnouncement] = useState("");
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  const description = [
    ...(describedByIds ?? []),
    error ? errorId : undefined,
    hint ? hintId : undefined,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={styles.fieldGroup}>
      <div className={styles.labelRow}>
        <label className={styles.fieldLabel} htmlFor={name}>{label}</label>
        {labelAction}
      </div>
      <div className={`${styles.inputShell} ${error || hasExternalError ? styles.inputError : ""}`}>
        <Icon className={styles.fieldIcon} aria-hidden="true" />
        <input
          ref={inputRef}
          id={name}
          name={name}
          className={styles.input}
          type={type === "password" && passwordVisible ? "text" : type}
          value={value}
          placeholder={placeholder}
          autoComplete={autoComplete}
          spellCheck={spellCheck}
          inputMode={inputMode}
          maxLength={maxLength}
          required={required}
          aria-invalid={Boolean(error || hasExternalError)}
          aria-describedby={description || undefined}
          onChange={(event) => onChange(event.currentTarget.value)}
          onFocus={() => {
            setAnnouncement("");
            onFocus?.();
          }}
          onBlur={(event) => {
            onBlur(event);
            setAnnouncement(getValidationError() ?? "");
          }}
        />
        {type === "password" && onTogglePassword ? (
          <button
            type="button"
            className={styles.passwordToggle}
            aria-label={authCopy.showPassword}
            aria-pressed={Boolean(passwordVisible)}
            onClick={onTogglePassword}
          >
            {passwordVisible ? (
              <EyeOff className={styles.fieldIcon} aria-hidden="true" />
            ) : (
              <Eye className={styles.fieldIcon} aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>
      <span id={`${name}-announcement`} className={sharedStyles.assistiveText} aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
      {belowInput}
      <p id={errorId} className={styles.fieldMessage}>
        {error ? (
          <>
            <span className={styles.errorIconSlot} aria-hidden="true">
              <CircleAlert className={styles.errorIcon} />
            </span>
            <span>{error}</span>
          </>
        ) : null}
      </p>
      {hint ? (
        <p id={hintId} className={styles.fieldHint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
