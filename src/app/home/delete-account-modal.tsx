"use client";

import { trapDialogFocus } from "@/app/components/dialog-focus";
import { useRetryAfter } from "@/app/auth/use-retry-after";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock, X } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useReducedMotion } from "@/app/(marketing)/use-media-query";
import { AuthField } from "@/app/auth/auth-field";
import layoutStyles from "@/app/auth/auth-layout.module.css";
import authStyles from "@/app/auth/auth.module.css";
import { AuthErrorAlert } from "@/app/auth/error-alert";
import { setPendingAuthSnackbar } from "@/app/components/pending-auth-snackbar";
import { authCopy } from "@/content/auth-copy";
import styles from "./delete-account-modal.module.css";

const EXIT_FALLBACK_MS = 320;

interface DeleteAccountModalProps {
  isOpen: boolean;
  onFocusEntered?: () => void;
  onClose: () => void;
  onClosed: () => void;
}

class DeleteAccountRequestError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

function mapDeleteAccountErrorResponse(
  status: number,
  body: { code?: unknown } | null,
): { message: string; code?: string } {
  if (status === 429 || body?.code === "RATE_LIMITED") {
    return { message: authCopy.errors.rateLimited, code: "RATE_LIMITED" };
  }
  if (body?.code === "INVALID_PASSWORD") {
    return { message: authCopy.errors.invalidPassword, code: "INVALID_PASSWORD" };
  }
  return { message: authCopy.errors.generic };
}

/**
 * Confirmation dialog for scheduling member account deletion.
 * Lazy-loaded on demand from /home, traps focus safely, and carries the snack bar to /auth#sign-in.
 */
export function DeleteAccountModal({
  isOpen,
  onFocusEntered,
  onClose,
  onClosed,
}: DeleteAccountModalProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const reducedMotion = useReducedMotion();

  const titleId = useId();
  const descId = useId();
  const errorId = useId();

  const dialogRef = useRef<HTMLDivElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const closingNotifiedRef = useRef(false);

  const [entered, setEntered] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [formError, setFormError] = useState<string | undefined>(undefined);

  const deleteWait = useRetryAfter();
  const deleteMutation = useMutation({
    mutationFn: async (currentPassword: string) => {
      let response: Response;
      try {
        response = await fetch("/api/auth/delete-account", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: currentPassword }),
        });
      } catch (error: unknown) {
        void error;
        throw new DeleteAccountRequestError(authCopy.errors.generic);
      }

      deleteWait.observe(response);
      const body = (await response.json().catch(() => null)) as
        | { ok?: boolean; code?: unknown }
        | null;

      if (!response.ok) {
        const mapped = mapDeleteAccountErrorResponse(response.status, body);
        throw new DeleteAccountRequestError(mapped.message, mapped.code);
      }

      return body;
    },
    onSuccess: () => {
      queryClient.clear();
      setPendingAuthSnackbar(authCopy.snackbar.accountDeletionScheduled);
      router.push("/auth#sign-in");
    },
    onError: (error) => {
      if (error instanceof DeleteAccountRequestError) {
        setFormError(error.message);
        if (error.code === "INVALID_PASSWORD") {
          passwordInputRef.current?.focus();
        }
      } else {
        setFormError(authCopy.errors.generic);
      }
    },
  });

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    closingNotifiedRef.current = false;
    // Move focus into the dialog before making the page behind it inert.
    passwordInputRef.current?.focus();
    onFocusEntered?.();

    const frameId = window.requestAnimationFrame(() => {
      setEntered(true);
    });

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.cancelAnimationFrame(frameId);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, onFocusEntered]);

  useEffect(() => {
    if (isOpen) {
      return;
    }

    if (reducedMotion) {
      if (!closingNotifiedRef.current) {
        closingNotifiedRef.current = true;
        onClosed();
      }
      return;
    }

    const timeoutId = window.setTimeout(() => {
      if (!closingNotifiedRef.current) {
        closingNotifiedRef.current = true;
        onClosed();
      }
    }, EXIT_FALLBACK_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [isOpen, onClosed, reducedMotion]);

  const handleTransitionEnd = useCallback(() => {
    if (!isOpen && !closingNotifiedRef.current) {
      closingNotifiedRef.current = true;
      onClosed();
    }
  }, [isOpen, onClosed]);

  const handleRequestClose = useCallback(() => {
    if (deleteMutation.isPending) {
      return;
    }
    onClose();
  }, [deleteMutation.isPending, onClose]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isOpen && dialogRef.current) trapDialogFocus(event, dialogRef.current);
    if (event.key === "Escape") {
      event.preventDefault();
      handleRequestClose();
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!password.trim() || deleteMutation.isPending || deleteWait.isBlocked()) {
      return;
    }
    setFormError(undefined);
    deleteMutation.mutate(password);
  };

  const canSubmit = password.trim().length > 0 && !deleteMutation.isPending && !deleteWait.blocked;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      tabIndex={-1}
      className={`${styles.overlay} ${
        isOpen && entered ? styles.overlayOpen : styles.overlayClosing
      }`}
      onKeyDown={handleKeyDown}
      onTransitionEnd={handleTransitionEnd}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleRequestClose();
        }
      }}
    >
      <div
        className={`${styles.modalContainer} ${
          isOpen && entered
            ? styles.modalContainerOpen
            : styles.modalContainerClosing
        }`}
      >
        <div className={`${layoutStyles.card} ${styles.modalCard}`}>
          <button
            type="button"
            className={styles.closeButton}
            aria-label={authCopy.verifyModal.closeLabel}
            disabled={deleteMutation.isPending}
            onClick={handleRequestClose}
          >
            <X className={styles.closeIcon} aria-hidden="true" />
          </button>

          <h2 id={titleId} className={`${layoutStyles.title} ${styles.modalTitle}`}>
            {authCopy.deleteAccount.dialogTitle}
          </h2>
          <p
            id={descId}
            className={`${layoutStyles.supporting} ${styles.modalSupporting}`}
          >
            {authCopy.deleteAccount.dialogText}
          </p>

          <form className={authStyles.form} onSubmit={handleSubmit} noValidate>
            <AuthErrorAlert id={errorId} message={formError} />
            <AuthField
              name="password"
              label={authCopy.deleteAccount.passwordLabel}
              placeholder={authCopy.deleteAccount.passwordPlaceholder}
              value={password}
              icon={Lock}
              autoComplete="current-password"
              type="password"
              inputRef={passwordInputRef}
              hasExternalError={Boolean(formError)}
              describedByIds={formError ? [errorId] : undefined}
              getValidationError={() => undefined}
              onChange={(value) => {
                setPassword(value);
                if (formError) {
                  setFormError(undefined);
                }
              }}
              onBlur={() => undefined}
              passwordVisible={passwordVisible}
              onTogglePassword={() => setPasswordVisible((visible) => !visible)}
            />

            <div className={authStyles.formActions}>
              <button
                type="submit"
                className={styles.dangerButton}
                disabled={!canSubmit}
                aria-busy={deleteMutation.isPending || undefined}
              >
                {authCopy.deleteAccount.confirmButton}
              </button>
              <button
                type="button"
                className={authStyles.tertiaryButton}
                disabled={deleteMutation.isPending}
                onClick={handleRequestClose}
              >
                {authCopy.deleteAccount.cancelButton}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
