"use client";

import { useMutation } from "@tanstack/react-query";
import { X } from "lucide-react";
import {
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useReducedMotion } from "@/app/(marketing)/use-media-query";
import layoutStyles from "@/app/auth/auth-layout.module.css";
import authStyles from "@/app/auth/auth.module.css";
import { AuthErrorAlert } from "@/app/auth/error-alert";
import { useSnackbar } from "@/app/components/snackbar-provider";
import { authCopy } from "@/content/auth-copy";
import styles from "./verification-modal.module.css";

const CODE_LENGTH = 6;
const EXIT_FALLBACK_MS = 320;
const SHAKE_DURATION_MS = 320;

interface VerificationModalProps {
  isOpen: boolean;
  email: string;
  initialResendAfterIso: string | null;
  onClose: () => void;
  onClosed: () => void;
  onVerified: () => void;
}

interface VerifyResponsePayload {
  ok?: boolean;
  code?: string;
}

interface ResendResponsePayload {
  ok?: boolean;
  alreadyVerified?: boolean;
  resendAfter?: string;
  code?: string;
}

function computeRemainingSeconds(
  resendAfterIso: string | null,
  nowMs: number,
): number {
  if (!resendAfterIso) {
    return 0;
  }
  const targetMs = Date.parse(resendAfterIso);
  if (Number.isNaN(targetMs)) {
    return 0;
  }
  return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
}

function formatCountdown(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selectors = [
    "a[href]",
    "button:not([disabled])",
    "input:not([disabled])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    '[tabindex]:not([tabindex="-1"])',
  ].join(", ");

  return Array.from(container.querySelectorAll<HTMLElement>(selectors)).filter(
    (element) =>
      element.getAttribute("aria-hidden") !== "true" &&
      !element.hasAttribute("hidden"),
  );
}

/**
 * Dynamic email verification dialog with 6-digit OTP boxes, server-derived resend countdown,
 * focus trap, and hosted snack bar slot.
 */
export function VerificationModal({
  isOpen,
  email,
  initialResendAfterIso,
  onClose,
  onClosed,
  onVerified,
}: VerificationModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const errorId = useId();

  const { showSnackbar, registerModalHost } = useSnackbar();
  const reducedMotion = useReducedMotion();

  const dialogRef = useRef<HTMLDivElement>(null);
  const snackbarHostRef = useRef<HTMLDivElement>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const shakeTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);

  const [entered, setEntered] = useState(false);
  const [digits, setDigits] = useState<string[]>(() =>
    Array.from({ length: CODE_LENGTH }, () => ""),
  );
  const [formError, setFormError] = useState<string | undefined>();
  const [hasCodeError, setHasCodeError] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [resendAfterOverride, setResendAfterOverride] = useState<string | null>(
    null,
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  const resendAfterIso = resendAfterOverride ?? initialResendAfterIso;

  const remainingSeconds = useMemo(
    () => computeRemainingSeconds(resendAfterIso, nowMs),
    [resendAfterIso, nowMs],
  );
  const canResend = remainingSeconds <= 0;

  useEffect(() => {
    if (!isOpen || remainingSeconds <= 0) {
      return;
    }

    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [isOpen, remainingSeconds]);

  useEffect(() => {
    if (isOpen) {
      registerModalHost(snackbarHostRef.current);
      const frame = window.requestAnimationFrame(() => {
        setEntered(true);
        inputRefs.current[0]?.focus();
      });

      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";

      return () => {
        window.cancelAnimationFrame(frame);
        document.body.style.overflow = previousOverflow;
        registerModalHost(null);
      };
    }

    registerModalHost(null);

    if (reducedMotion) {
      onClosed();
      return;
    }

    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      onClosed();
    }, EXIT_FALLBACK_MS);

    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [isOpen, reducedMotion, registerModalHost, onClosed]);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  const triggerShake = useCallback(() => {
    if (reducedMotion) {
      return;
    }
    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
    }
    setIsShaking(false);
    window.requestAnimationFrame(() => {
      setIsShaking(true);
    });
    shakeTimerRef.current = window.setTimeout(() => {
      setIsShaking(false);
      shakeTimerRef.current = null;
    }, SHAKE_DURATION_MS);
  }, [reducedMotion]);

  const clearDigitsAndFocusFirst = useCallback(() => {
    setDigits(Array.from({ length: CODE_LENGTH }, () => ""));
    window.requestAnimationFrame(() => {
      inputRefs.current[0]?.focus();
    });
  }, []);

  const verifyMutation = useMutation({
    mutationFn: async (code: string) => {
      const response = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ code }),
      });

      let payload: VerifyResponsePayload | null = null;
      try {
        payload = (await response.json()) as VerifyResponsePayload;
      } catch {
        payload = null;
      }

      if (!response.ok) {
        return {
          ok: false as const,
          status: response.status,
          code: payload?.code ?? "INTERNAL_ERROR",
        };
      }

      return { ok: true as const };
    },
    onSuccess: (result) => {
      if (result.ok) {
        setFormError(undefined);
        setHasCodeError(false);
        onVerified();
        return;
      }

      if (result.status === 429 || result.code === "RATE_LIMITED") {
        setFormError(authCopy.errors.rateLimited);
        setHasCodeError(false);
        return;
      }

      if (result.code === "INVALID_CODE") {
        setFormError(authCopy.errors.invalidCode);
        setHasCodeError(true);
        clearDigitsAndFocusFirst();
        triggerShake();
        return;
      }

      if (result.code === "EXPIRED_CODE") {
        setFormError(authCopy.errors.expiredCode);
        setHasCodeError(true);
        clearDigitsAndFocusFirst();
        triggerShake();
        return;
      }

      if (result.code === "TOO_MANY_ATTEMPTS") {
        setFormError(authCopy.errors.tooManyWrongCodes);
        setHasCodeError(true);
        clearDigitsAndFocusFirst();
        triggerShake();
        return;
      }

      setFormError(authCopy.errors.generic);
      setHasCodeError(false);
    },
    onError: () => {
      setFormError(authCopy.errors.generic);
      setHasCodeError(false);
    },
  });

  const resendMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/auth/resend-code", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });

      let payload: ResendResponsePayload | null = null;
      try {
        payload = (await response.json()) as ResendResponsePayload;
      } catch {
        payload = null;
      }

      if (!response.ok) {
        return {
          ok: false as const,
          status: response.status,
          code: payload?.code ?? "INTERNAL_ERROR",
        };
      }

      return {
        ok: true as const,
        alreadyVerified: Boolean(payload?.alreadyVerified),
        resendAfter: payload?.resendAfter ?? null,
      };
    },
    onSuccess: (result) => {
      if (!result.ok) {
        if (result.status === 429 || result.code === "RATE_LIMITED") {
          setFormError(authCopy.errors.rateLimited);
          return;
        }
        setFormError(authCopy.errors.generic);
        return;
      }

      if (result.alreadyVerified) {
        onVerified();
        return;
      }

      setFormError(undefined);
      setHasCodeError(false);
      if (result.resendAfter) {
        setResendAfterOverride(result.resendAfter);
        setNowMs(Date.now());
      }
      showSnackbar(authCopy.snackbar.resendSuccess);
    },
    onError: () => {
      setFormError(authCopy.errors.generic);
    },
  });

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab" || !dialogRef.current) {
        return;
      }

      const focusables = getFocusableElements(dialogRef.current);
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        if (!active || !dialogRef.current.contains(active) || active === first) {
          event.preventDefault();
          last?.focus();
        }
        return;
      }

      if (!active || !dialogRef.current.contains(active) || active === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, onClose]);

  const joinedCode = digits.join("");
  const supportingText = authCopy.verifyModal.textTemplate.replace(
    "{email}",
    email,
  );

  function handleDigitChange(index: number, rawValue: string) {
    const cleaned = rawValue.replace(/\D/g, "");
    setFormError(undefined);
    setHasCodeError(false);

    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    if (cleaned.length > 1) {
      const next = [...digits];
      let targetIndex = cleaned.length >= CODE_LENGTH ? 0 : index;
      for (const ch of cleaned) {
        if (targetIndex >= CODE_LENGTH) {
          break;
        }
        next[targetIndex] = ch;
        targetIndex += 1;
      }
      setDigits(next);
      const focusIndex = Math.min(targetIndex, CODE_LENGTH - 1);
      inputRefs.current[focusIndex]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });

    if (index < CODE_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleDigitKeyDown(
    index: number,
    event: KeyboardEvent<HTMLInputElement>,
  ) {
    if (event.key === "Backspace") {
      if (digits[index]) {
        setDigits((prev) => {
          const next = [...prev];
          next[index] = "";
          return next;
        });
        setFormError(undefined);
        setHasCodeError(false);
        event.preventDefault();
        return;
      }

      if (index > 0) {
        setDigits((prev) => {
          const next = [...prev];
          next[index - 1] = "";
          return next;
        });
        setFormError(undefined);
        setHasCodeError(false);
        inputRefs.current[index - 1]?.focus();
        event.preventDefault();
      }
      return;
    }

    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      inputRefs.current[index - 1]?.focus();
      return;
    }

    if (event.key === "ArrowRight" && index < CODE_LENGTH - 1) {
      event.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(
    index: number,
    event: ClipboardEvent<HTMLInputElement>,
  ) {
    const pastedDigits = event.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, CODE_LENGTH);

    if (!pastedDigits) {
      return;
    }

    event.preventDefault();
    setFormError(undefined);
    setHasCodeError(false);

    const startIndex = pastedDigits.length === CODE_LENGTH ? 0 : index;
    const next = [...digits];
    let writeIndex = startIndex;

    for (const ch of pastedDigits) {
      if (writeIndex >= CODE_LENGTH) {
        break;
      }
      next[writeIndex] = ch;
      writeIndex += 1;
    }

    setDigits(next);
    const focusIndex = Math.min(writeIndex, CODE_LENGTH - 1);
    inputRefs.current[focusIndex]?.focus();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (joinedCode.length !== CODE_LENGTH || verifyMutation.isPending) {
      return;
    }
    verifyMutation.mutate(joinedCode);
  }

  return (
    <div
      className={`${styles.overlay} ${
        isOpen && entered ? styles.overlayOpen : styles.overlayClosing
      }`}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className={`${styles.dialog} ${
          isOpen && entered ? styles.dialogOpen : styles.dialogClosing
        }`}
        onTransitionEnd={(event) => {
          if (!isOpen && event.currentTarget === event.target) {
            if (exitTimerRef.current !== null) {
              window.clearTimeout(exitTimerRef.current);
              exitTimerRef.current = null;
            }
            onClosed();
          }
        }}
      >
        <div className={layoutStyles.frame}>
          <div className={`${layoutStyles.card} ${styles.modalCard}`}>
            <button
              type="button"
              className={styles.closeButton}
              aria-label={authCopy.verifyModal.closeLabel}
              onClick={onClose}
            >
              <X className={styles.closeIcon} aria-hidden="true" />
            </button>

            <h2 id={titleId} className={`${layoutStyles.title} ${styles.modalTitle}`}>
              {authCopy.verifyModal.title}
            </h2>
            <p
              id={descriptionId}
              className={`${layoutStyles.supporting} ${styles.modalSupporting}`}
            >
              {supportingText}
            </p>

            <form className={styles.modalForm} noValidate onSubmit={handleSubmit}>
              <AuthErrorAlert id={errorId} message={formError} />

              <div
                className={`${styles.otpRow} ${
                  isShaking ? styles.otpRowShake : ""
                }`}
              >
                {digits.map((digit, index) => (
                  <input
                    key={authCopy.verifyModal.digitLabels[index]}
                    ref={(node) => {
                      inputRefs.current[index] = node;
                    }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete={index === 0 ? "one-time-code" : "off"}
                    aria-label={authCopy.verifyModal.digitLabels[index]}
                    aria-invalid={hasCodeError || undefined}
                    aria-describedby={formError ? errorId : undefined}
                    className={`${styles.otpBox} ${
                      hasCodeError ? styles.otpBoxInvalid : ""
                    }`}
                    value={digit}
                    onChange={(event) =>
                      handleDigitChange(index, event.target.value)
                    }
                    onKeyDown={(event) => handleDigitKeyDown(index, event)}
                    onPaste={(event) => handlePaste(index, event)}
                  />
                ))}
              </div>

              <button
                type="submit"
                className={authStyles.submitButton}
                disabled={joinedCode.length !== CODE_LENGTH || verifyMutation.isPending}
                aria-busy={verifyMutation.isPending || undefined}
              >
                {authCopy.verifyModal.button}
              </button>
            </form>
          </div>

          <div className={`${authStyles.swapLine} ${styles.resendBar}`}>
            <span
              className={`${styles.resendState} ${
                canResend ? styles.resendHidden : styles.resendVisible
              }`}
              aria-hidden={canResend}
            >
              {authCopy.verifyModal.countdownLabel}{" "}
              <span className={styles.countdownTime}>
                {formatCountdown(remainingSeconds)}
              </span>
            </span>

            <button
              type="button"
              className={`${styles.resendButton} ${styles.resendState} ${
                canResend ? styles.resendVisible : styles.resendHidden
              }`}
              disabled={!canResend || resendMutation.isPending}
              aria-busy={resendMutation.isPending || undefined}
              aria-hidden={!canResend}
              tabIndex={canResend ? undefined : -1}
              onClick={() => resendMutation.mutate()}
            >
              {authCopy.verifyModal.resend}
            </button>
          </div>
        </div>

        <div ref={snackbarHostRef} />
      </div>
    </div>
  );
}
