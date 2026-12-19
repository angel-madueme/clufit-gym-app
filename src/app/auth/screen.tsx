"use client";

import { useMutation } from "@tanstack/react-query";
import { Hash, Lock, Mail, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { SiteWordmark } from "@/app/(marketing)/site-wordmark";
import { consumePendingAuthSnackbar } from "@/app/components/pending-auth-snackbar";
import { useSnackbar } from "@/app/components/snackbar-provider";
import { authCopy } from "@/content/auth-copy";
import { AuthField } from "./auth-field";
import { AuthConsent, AuthSocialButtons, AuthSwapLine, navigateToGoogleSignIn } from "./auth-extras";
import { AuthErrorAlert } from "./error-alert";
import layoutStyles from "./auth-layout.module.css";
import {
  formatPasswordChecklistAnnouncement,
  PasswordChecklist,
} from "./password-checklist";
import {
  emailError,
  fieldError,
  sanitizeDigits,
  viewFromHash,
  type AuthFieldName,
  type AuthView,
} from "./validation";
import styles from "./auth.module.css";
import { useRetryAfter } from "./use-retry-after";

type FieldValues = Record<
  "fullName" | "email" | "memberNumber" | "password",
  string
>;
const INITIAL_VALUES: FieldValues = {
  fullName: "",
  email: "",
  memberNumber: "",
  password: "",
};

interface SignUpPayload {
  fullName: string;
  email: string;
  memberNumber: string;
  password: string;
}

interface SignUpErrorTarget {
  target: "form" | "password";
  message: string;
}

class SignUpRequestError extends Error {
  readonly target: "form" | "password";

  constructor(error: SignUpErrorTarget) {
    super(error.message);
    this.target = error.target;
  }
}

interface SignInPayload {
  email: string;
  password: string;
}

class SignInRequestError extends Error {
  constructor(message: string) {
    super(message);
  }
}

class ForgotPasswordRequestError extends Error {
  constructor(message: string) {
    super(message);
  }
}

interface ResetPasswordErrorTarget {
  target: "form" | "password" | "expired";
  message: string;
}

class ResetPasswordRequestError extends Error {
  readonly target: "form" | "password" | "expired";

  constructor(error: ResetPasswordErrorTarget) {
    super(error.message);
    this.target = error.target;
  }
}

function mapForgotPasswordErrorResponse(
  status: number,
  body: { code?: unknown } | null,
): string {
  if (status === 429 || body?.code === "RATE_LIMITED") {
    return authCopy.errors.rateLimited;
  }
  return authCopy.errors.generic;
}

function mapResetPasswordErrorResponse(
  status: number,
  body: { code?: unknown } | null,
): ResetPasswordErrorTarget {
  if (status === 429 || body?.code === "RATE_LIMITED") {
    return { target: "form", message: authCopy.errors.rateLimited };
  }
  if (body?.code === "BREACHED_PASSWORD") {
    return { target: "password", message: authCopy.errors.breachedPassword };
  }
  if (body?.code === "INVALID_TOKEN") {
    return { target: "expired", message: authCopy.errors.invalidResetToken };
  }
  return { target: "form", message: authCopy.errors.generic };
}

/**
 * Maps sign-in HTTP status and machine error codes to approved UI messages.
 * Shows INVALID_CREDENTIALS only for INVALID_CREDENTIALS, rate-limit copy for 429/RATE_LIMITED,
 * and generic copy for everything else.
 */
export function mapSignInErrorResponse(
  status: number,
  body: { code?: unknown } | null,
): string {
  if (status === 429 || body?.code === "RATE_LIMITED") {
    return authCopy.errors.rateLimited;
  }
  if (body?.code === "INVALID_CREDENTIALS") {
    return authCopy.errors.invalidCredentials;
  }
  return authCopy.errors.generic;
}

/**
 * Maps sign-up HTTP status and machine error codes to approved UI messages.
 * Refusal shows only for REFUSAL, 429/RATE_LIMITED shows rate-limit copy,
 * BREACHED_PASSWORD targets the password field with form-level alert copy,
 * and every other failure (including 403, 5xx, and network errors) shows generic copy.
 */
export function mapSignUpErrorResponse(
  status: number,
  body: { code?: unknown } | null,
): SignUpErrorTarget {
  if (status === 429 || body?.code === "RATE_LIMITED") {
    return { target: "form", message: authCopy.errors.rateLimited };
  }
  if (body?.code === "BREACHED_PASSWORD") {
    return { target: "password", message: authCopy.errors.breachedPassword };
  }
  if (body?.code === "REFUSAL") {
    return { target: "form", message: authCopy.errors.signUpRefusal };
  }
  return { target: "form", message: authCopy.errors.generic };
}

export function AuthScreen() {
  const signInWait = useRetryAfter();
  const signUpWait = useRetryAfter();
  const forgotPasswordWait = useRetryAfter();
  const setPasswordWait = useRetryAfter();
  const googleCompleteWait = useRetryAfter();
  const router = useRouter();
  const { showSnackbar } = useSnackbar();
  const [view, setView] = useState<AuthView>("sign-in");
  const [hashResolved, setHashResolved] = useState(false);
  const [values, setValues] = useState<FieldValues>(INITIAL_VALUES);
  const [touched, setTouched] = useState<Partial<Record<AuthFieldName, boolean>>>({});
  const [emailStarted, setEmailStarted] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [signInError, setSignInError] = useState<string | undefined>(undefined);
  const [googleCompleteError, setGoogleCompleteError] = useState<string | undefined>(undefined);
  const [signUpError, setSignUpError] = useState<string | undefined>(undefined);
  const [forgotPasswordError, setForgotPasswordError] = useState<
    string | undefined
  >(undefined);
  const [forgotPasswordConfirmed, setForgotPasswordConfirmed] = useState(false);
  const [setPasswordToken, setSetPasswordToken] = useState<string | null>(null);
  const [tokenStatus, setTokenStatus] = useState<
    "idle" | "checking" | "valid" | "invalid"
  >("idle");
  const [setPasswordError, setSetPasswordError] = useState<string | undefined>(
    undefined,
  );
  const [setPasswordSubmitAttempted, setSetPasswordSubmitAttempted] =
    useState(false);
  const [signUpPasswordBreached, setSignUpPasswordBreached] = useState(false);
  const [setPasswordBreached, setSetPasswordBreached] = useState(false);
  const [signUpSubmitAttempted, setSignUpSubmitAttempted] = useState(false);
  const [checklistAnnouncement, setChecklistAnnouncement] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const memberNumberInputRef = useRef<HTMLInputElement>(null);
  const carriedEmailRef = useRef("");
  const activeTokenCheckRef = useRef(0);

  const googleCompleteMutation = useMutation({
    mutationFn: async (memberNumber: string) => {
      const response = await fetch("/api/auth/google/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberNumber }),
      });
      googleCompleteWait.observe(response);
      const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
      if (!response.ok) {
        if (response.status === 429 || body?.code === "RATE_LIMITED") {
          throw new Error(authCopy.errors.rateLimited);
        }
        if (body?.code === "REFUSAL") throw new Error(authCopy.errors.signUpRefusal);
        throw new Error(authCopy.errors.googleFailed);
      }
      return body;
    },
    onSuccess: () => router.push("/home"),
    onError: (error) => {
      const message = error instanceof Error ? error.message : authCopy.errors.googleFailed;
      setGoogleCompleteError(message);
      if (message === authCopy.errors.signUpRefusal) memberNumberInputRef.current?.focus();
    },
  });

  const signInMutation = useMutation({
    mutationFn: async (payload: SignInPayload) => {
      let response: Response;
      try {
        response = await fetch("/api/auth/sign-in", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch (error: unknown) {
        void error;
        throw new SignInRequestError(authCopy.errors.generic);
      }

      signInWait.observe(response);
      const body = (await response.json().catch(() => null)) as
        | { ok?: boolean; code?: unknown }
        | null;

      if (!response.ok) {
        throw new SignInRequestError(
          mapSignInErrorResponse(response.status, body),
        );
      }

      return body;
    },
    onSuccess: () => {
      setSignInError(undefined);
      router.push("/home");
    },
    onError: (error) => {
      setSignInError(
        error instanceof SignInRequestError
          ? error.message
          : authCopy.errors.generic,
      );
    },
  });

  const signUpMutation = useMutation({
    mutationFn: async (payload: SignUpPayload) => {
      let response: Response;
      try {
        response = await fetch("/api/auth/sign-up", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch (error: unknown) {
        void error;
        throw new SignUpRequestError({
          target: "form",
          message: authCopy.errors.generic,
        });
      }

      signUpWait.observe(response);
      const body = (await response.json().catch(() => null)) as
        | { ok?: boolean; code?: unknown }
        | null;

      if (!response.ok) {
        throw new SignUpRequestError(
          mapSignUpErrorResponse(response.status, body),
        );
      }

      return body;
    },
    onSuccess: () => {
      setSignUpError(undefined);
      setSignUpPasswordBreached(false);
      router.push("/home");
    },
    onError: (error) => {
      if (error instanceof SignUpRequestError && error.target === "password") {
        setSignUpPasswordBreached(true);
        setSignUpError(error.message);
        passwordInputRef.current?.focus();
      } else {
        setSignUpPasswordBreached(false);
        setSignUpError(
          error instanceof SignUpRequestError
            ? error.message
            : authCopy.errors.generic,
        );
      }
      setChecklistAnnouncement(
        formatPasswordChecklistAnnouncement(values.password),
      );
    },
  });

  const forgotPasswordMutation = useMutation({
    mutationFn: async (payload: { email: string }) => {
      let response: Response;
      try {
        response = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch (error: unknown) {
        void error;
        throw new ForgotPasswordRequestError(authCopy.errors.generic);
      }

      forgotPasswordWait.observe(response);
      const body = (await response.json().catch(() => null)) as
        | { ok?: boolean; code?: unknown }
        | null;

      if (!response.ok) {
        throw new ForgotPasswordRequestError(
          mapForgotPasswordErrorResponse(response.status, body),
        );
      }

      return body;
    },
    onSuccess: () => {
      setForgotPasswordError(undefined);
      setForgotPasswordConfirmed(true);
    },
    onError: (error) => {
      setForgotPasswordConfirmed(false);
      setForgotPasswordError(
        error instanceof ForgotPasswordRequestError
          ? error.message
          : authCopy.errors.generic,
      );
    },
  });

  const setPasswordMutation = useMutation({
    mutationFn: async (payload: { token: string; password: string }) => {
      let response: Response;
      try {
        response = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch (error: unknown) {
        void error;
        throw new ResetPasswordRequestError({
          target: "form",
          message: authCopy.errors.generic,
        });
      }

      setPasswordWait.observe(response);
      const body = (await response.json().catch(() => null)) as
        | { ok?: boolean; code?: unknown }
        | null;

      if (!response.ok) {
        throw new ResetPasswordRequestError(
          mapResetPasswordErrorResponse(response.status, body),
        );
      }

      return body;
    },
  });

  const { reset: resetSignInMutation } = signInMutation;
  const { reset: resetSignUpMutation } = signUpMutation;
  const { reset: resetForgotPasswordMutation } = forgotPasswordMutation;
  const { reset: resetSetPasswordMutation } = setPasswordMutation;
  const { reset: resetGoogleCompleteMutation } = googleCompleteMutation;

  const resolveLocation = useCallback(() => {
    const nextView = viewFromHash(window.location.hash);
    const carriedEmail =
      nextView === "reset-password" ? carriedEmailRef.current : "";
    carriedEmailRef.current = "";

    setHashResolved(true);
    setValues(
      carriedEmail
        ? { ...INITIAL_VALUES, email: carriedEmail }
        : INITIAL_VALUES,
    );
    setTouched({});
    setEmailStarted(false);
    setPasswordVisible(false);
    setSignInError(undefined);
    setGoogleCompleteError(undefined);
    setSignUpError(undefined);
    setForgotPasswordError(undefined);
    setForgotPasswordConfirmed(false);
    setSetPasswordError(undefined);
    setSetPasswordSubmitAttempted(false);
    setSignUpPasswordBreached(false);
    setSetPasswordBreached(false);
    setSignUpSubmitAttempted(false);
    setChecklistAnnouncement("");
    resetSignInMutation();
    resetSignUpMutation();
    resetForgotPasswordMutation();
    resetSetPasswordMutation();
    resetGoogleCompleteMutation();

    if (!nextView) {
      activeTokenCheckRef.current += 1;
      setSetPasswordToken(null);
      setTokenStatus("idle");
      window.history.replaceState(null, "", `${window.location.pathname}#sign-in`);
      setView("sign-in");
      const pending = consumePendingAuthSnackbar();
      if (pending) {
        showSnackbar(pending);
      }
      return;
    }

    if (nextView === "sign-in") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("google") === "error") {
        setSignInError(authCopy.errors.googleFailed);
        window.history.replaceState(null, "", `${window.location.pathname}#sign-in`);
      }
    }

    if (nextView === "set-password") {
      const params = new URLSearchParams(window.location.search);
      const rawToken = params.get("token")?.trim() ?? "";
      if (window.location.search) {
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}#set-password`,
        );
      }
      setView("set-password");

      const checkId = activeTokenCheckRef.current + 1;
      activeTokenCheckRef.current = checkId;

      if (!rawToken) {
        setSetPasswordToken(null);
        setTokenStatus("invalid");
        return;
      }

      setSetPasswordToken(rawToken);
      setTokenStatus("checking");
      void (async () => {
        try {
          const response = await fetch("/api/auth/check-reset-token", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: rawToken }),
          });
          const body = (await response.json().catch(() => null)) as
            | { valid?: boolean }
            | null;
          if (activeTokenCheckRef.current !== checkId) {
            return;
          }
          setTokenStatus(response.ok && body?.valid === true ? "valid" : "invalid");
        } catch {
          if (activeTokenCheckRef.current !== checkId) {
            return;
          }
          setTokenStatus("invalid");
        }
      })();
      return;
    }

    activeTokenCheckRef.current += 1;
    setSetPasswordToken(null);
    setTokenStatus("idle");
    setView(nextView);
    if (nextView === "sign-in") {
      const pending = consumePendingAuthSnackbar();
      if (pending) {
        showSnackbar(pending);
      }
    }
  }, [
    resetForgotPasswordMutation,
    resetSetPasswordMutation,
    resetGoogleCompleteMutation,
    resetSignInMutation,
    resetSignUpMutation,
    showSnackbar,
  ]);

  useEffect(() => {
    const initialRead = window.setTimeout(resolveLocation, 0);
    window.addEventListener("hashchange", resolveLocation);
    return () => {
      window.clearTimeout(initialRead);
      window.removeEventListener("hashchange", resolveLocation);
    };
  }, [resolveLocation]);

  useEffect(() => {
    if (hashResolved) headingRef.current?.focus();
  }, [view, hashResolved]);

  const updateValue = (field: keyof FieldValues, value: string) => {
    let cleanValue = value;
    if (field === "memberNumber") {
      cleanValue = sanitizeDigits(value, 6);
    }
    setValues((current) => ({ ...current, [field]: cleanValue }));
    if (field === "email") setEmailStarted(true);
    if (field === "password") {
      setSignUpPasswordBreached(false);
      setSetPasswordBreached(false);
      setChecklistAnnouncement("");
    }
    if (signInError) {
      setSignInError(undefined);
    }
    if (signUpError) {
      setSignUpError(undefined);
    }
    if (forgotPasswordError) {
      setForgotPasswordError(undefined);
    }
    if (forgotPasswordConfirmed) {
      setForgotPasswordConfirmed(false);
    }
    if (setPasswordError) {
      setSetPasswordError(undefined);
    }
  };

  const onFocusField = (field: keyof FieldValues) => () => {
    if (field === "password") {
      setChecklistAnnouncement("");
    }
  };

  const onBlur = (field: keyof FieldValues, signUpPassword = false) => () => {
    setTouched((current) => ({ ...current, [field]: true }));
    if (field === "password" && signUpPassword) {
      setChecklistAnnouncement(
        formatPasswordChecklistAnnouncement(values.password),
      );
    }
  };

  const validate = (field: keyof FieldValues, signUpPassword = false) => {
    return fieldError(field, values[field], true, { signUpPassword });
  };

  const errorFor = (field: keyof FieldValues, signUpPassword = false) => {
    if (field === "email") {
      return emailStarted || touched.email ? emailError(values.email) : undefined;
    }
    if (!touched[field]) return undefined;
    return validate(field, signUpPassword);
  };

  const isValid = (fields: Array<keyof FieldValues>, signUp = false) =>
    fields.every((field) => validate(field, signUp) === undefined);

  const signInValid = isValid(["email", "password"]);
  const signUpValid = isValid(
    ["fullName", "email", "memberNumber", "password"],
    true,
  );
  const resetValid = isValid(["email"]);
  const setPasswordValid = isValid(["password"], true);
  const googleCompleteValid = fieldError("memberNumber", values.memberNumber) === undefined;

  const submitSignIn = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signInValid || signInMutation.isPending || signInWait.isBlocked()) return;
    setSignInError(undefined);
    signInMutation.mutate({
      email: values.email,
      password: values.password,
    });
  };

  const submitSignUp = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSignUpSubmitAttempted(true);
    if (!signUpValid) {
      setChecklistAnnouncement(
        formatPasswordChecklistAnnouncement(values.password),
      );
      return;
    }
    if (signUpMutation.isPending || signUpWait.isBlocked()) return;
    setSignUpError(undefined);
    setSignUpPasswordBreached(false);
    signUpMutation.mutate({
      fullName: values.fullName,
      email: values.email,
      memberNumber: values.memberNumber,
      password: values.password,
    });
  };

  const submitReset = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!resetValid || forgotPasswordMutation.isPending || forgotPasswordWait.isBlocked()) return;
    setForgotPasswordError(undefined);
    setForgotPasswordConfirmed(false);
    forgotPasswordMutation.mutate({ email: values.email });
  };

  const submitSetPassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSetPasswordSubmitAttempted(true);
    if (!setPasswordValid) {
      setChecklistAnnouncement(
        formatPasswordChecklistAnnouncement(values.password),
      );
      return;
    }
    if (!setPasswordToken || setPasswordMutation.isPending || setPasswordWait.isBlocked()) return;
    setSetPasswordError(undefined);
    setSetPasswordBreached(false);
    setPasswordMutation.mutate(
      { token: setPasswordToken, password: values.password },
      {
        onSuccess: () => {
          setSetPasswordError(undefined);
          setSetPasswordBreached(false);
          setSetPasswordToken(null);
          showSnackbar(authCopy.snackbar.passwordResetSuccess);
          window.history.replaceState(
            null,
            "",
            `${window.location.pathname}#sign-in`,
          );
          resolveLocation();
        },
        onError: (error) => {
          if (error instanceof ResetPasswordRequestError) {
            if (error.target === "expired") {
              setSetPasswordError(undefined);
              setSetPasswordBreached(false);
              setSetPasswordToken(null);
              setTokenStatus("invalid");
            } else if (error.target === "password") {
              setSetPasswordBreached(true);
              setSetPasswordError(error.message);
              passwordInputRef.current?.focus();
            } else {
              setSetPasswordBreached(false);
              setSetPasswordError(error.message);
            }
          } else {
            setSetPasswordBreached(false);
            setSetPasswordError(authCopy.errors.generic);
          }
          setChecklistAnnouncement(
            formatPasswordChecklistAnnouncement(values.password),
          );
        },
      },
    );
  };

  const submitGoogleComplete = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!googleCompleteValid || googleCompleteWait.blocked || googleCompleteMutation.isPending) return;
    setGoogleCompleteError(undefined);
    googleCompleteMutation.mutate(values.memberNumber);
  };

  const field = (
    name: keyof FieldValues,
    label: string,
    placeholder: string,
    autoComplete:
      | "name"
      | "email"
      | "tel"
      | "new-password"
      | "current-password"
      | "off",
    Icon: typeof Mail,
    options: {
      type?: string;
      maxLength?: number;
      inputMode?: "text" | "email" | "tel" | "numeric";
      signUpPassword?: boolean;
      hint?: string;
      belowInput?: ReactNode;
      describedByIds?: readonly string[];
      hasExternalError?: boolean;
      inputRef?: Ref<HTMLInputElement>;
      labelAction?: ReactNode;
    } = {},
  ) => (
    <AuthField
      key={name}
      name={name}
      label={label}
      labelAction={options.labelAction}
      placeholder={placeholder}
      value={values[name]}
      icon={Icon}
      autoComplete={autoComplete}
      error={errorFor(name, options.signUpPassword)}
      hasExternalError={options.hasExternalError}
      inputRef={options.inputRef}
      getValidationError={() => validate(name, options.signUpPassword)}
      hint={options.hint}
      belowInput={options.belowInput}
      describedByIds={options.describedByIds}
      inputMode={options.inputMode}
      maxLength={options.maxLength}
      type={options.type}
      onChange={(value) => updateValue(name, value)}
      onFocus={onFocusField(name)}
      onBlur={onBlur(name, options.signUpPassword)}
      passwordVisible={options.type === "password" ? passwordVisible : undefined}
      onTogglePassword={
        options.type === "password"
          ? () => setPasswordVisible((visible) => !visible)
          : undefined
      }
    />
  );

  const currentTitle =
    view === "sign-in"
      ? authCopy.signIn.title
      : view === "sign-up"
        ? authCopy.signUp.title
        : view === "complete-sign-up"
          ? authCopy.completeSignUp.title
          : view === "set-password"
          ? authCopy.setPassword.title
          : authCopy.resetPassword.title;

  return (
    <main className={layoutStyles.page}>
      <header className={layoutStyles.header}>
        <div className={layoutStyles.headerInner}>
          <SiteWordmark />
        </div>
      </header>
      <section
        className={`${layoutStyles.authArea} ${hashResolved ? "" : layoutStyles.pending}`}
        aria-labelledby="auth-title"
        aria-hidden={!hashResolved}
        inert={!hashResolved}
      >
        <div className={layoutStyles.frame}>
          <div className={layoutStyles.card}>
            <h1 id="auth-title" ref={headingRef} tabIndex={-1} className={layoutStyles.title}>
              {currentTitle}
            </h1>

            {view === "sign-in" ? (
              <>
                <p className={layoutStyles.supporting}>{authCopy.signIn.supporting}</p>
                <form className={styles.form} onSubmit={submitSignIn} noValidate>
                  <AuthErrorAlert id="sign-in-form-error" message={signInError} />
                  {field("email", authCopy.signIn.emailLabel, authCopy.signIn.emailPlaceholder, "email", Mail, { type: "email", inputMode: "email" })}
                  {field("password", authCopy.signIn.passwordLabel, authCopy.signIn.passwordPlaceholder, "current-password", Lock, {
                    type: "password",
                    labelAction: (
                      <a
                        className={styles.textLink}
                        href="#reset-password"
                        onClick={() => {
                          carriedEmailRef.current = values.email;
                        }}
                      >
                        {authCopy.signIn.forgotPassword}
                      </a>
                    ),
                  })}
                  <div className={styles.formActions}>
                    <button
                      className={styles.submitButton}
                      type="submit"
                      disabled={!signInValid || signInMutation.isPending || signInWait.blocked}
                      aria-busy={signInMutation.isPending || undefined}
                    >
                      {authCopy.signIn.submit}
                    </button>
                  </div>
                </form>
                <AuthSocialButtons onGoogleClick={() => navigateToGoogleSignIn()} />
              </>
            ) : null}

            {view === "sign-up" ? (
              <>
                <p className={layoutStyles.supporting}>{authCopy.signUp.supporting}</p>
                <form className={styles.form} onSubmit={submitSignUp} noValidate>
                  <AuthErrorAlert id="sign-up-form-error" message={signUpError} />
                  {field("fullName", authCopy.signUp.fullNameLabel, authCopy.signUp.fullNamePlaceholder, "name", UserRound)}
                  {field("email", authCopy.signUp.emailLabel, authCopy.signUp.emailPlaceholder, "email", Mail, { type: "email", inputMode: "email" })}
                  {field("memberNumber", authCopy.signUp.memberNumberLabel, authCopy.signUp.memberNumberPlaceholder, "off", Hash, { inputMode: "numeric", maxLength: 6, hint: authCopy.signUp.memberNumberHint })}
                  {field("password", authCopy.signUp.passwordLabel, authCopy.signUp.passwordPlaceholder, "new-password", Lock, {
                    type: "password",
                    signUpPassword: true,
                    hasExternalError: signUpPasswordBreached,
                    inputRef: passwordInputRef,
                    describedByIds: signUpPasswordBreached
                      ? ["sign-up-form-error", "password-checklist"]
                      : ["password-checklist"],
                    belowInput: (
                      <PasswordChecklist
                        id="password-checklist"
                        password={values.password}
                        showErrors={Boolean(touched.password || signUpSubmitAttempted)}
                        announcement={checklistAnnouncement}
                        announcementId="password-checklist-announcement"
                      />
                    ),
                  })}
                  <AuthConsent />
                  <div className={styles.formActions}>
                    <button
                      className={styles.submitButton}
                      type="submit"
                      disabled={
                        !signUpValid ||
                        signUpWait.blocked || signUpMutation.isPending ||
                        signUpPasswordBreached
                      }
                      aria-busy={signUpMutation.isPending || undefined}
                    >
                      {authCopy.signUp.submit}
                    </button>
                  </div>
                </form>
                <AuthSocialButtons onGoogleClick={() => navigateToGoogleSignIn()} />
              </>
            ) : null}

            {view === "reset-password" ? (
              <div key="reset-password" className={styles.viewEnter}>
                <p className={layoutStyles.supporting}>{authCopy.resetPassword.supporting}</p>
                <form className={styles.form} onSubmit={submitReset} noValidate>
                  {forgotPasswordConfirmed ? (
                    <AuthErrorAlert
                      id="reset-password-confirmation"
                      variant="success"
                      message={authCopy.resetPassword.confirmation}
                    />
                  ) : (
                    <AuthErrorAlert
                      id="reset-password-form-error"
                      message={forgotPasswordError}
                    />
                  )}
                  {field("email", authCopy.resetPassword.emailLabel, authCopy.resetPassword.emailPlaceholder, "email", Mail, { type: "email", inputMode: "email" })}
                  <div className={styles.formActions}>
                    <button
                      className={styles.submitButton}
                      type="submit"
                      disabled={!resetValid || forgotPasswordMutation.isPending || forgotPasswordWait.blocked}
                      aria-busy={forgotPasswordMutation.isPending || undefined}
                    >
                      {authCopy.resetPassword.submit}
                    </button>
                  </div>
                </form>
              </div>
            ) : null}

            {view === "set-password" ? (
              <div key="set-password" className={styles.viewEnter}>
                {tokenStatus === "invalid" ? (
                  <div className={styles.form}>
                    <AuthErrorAlert
                      id="set-password-expired-error"
                      message={authCopy.errors.invalidResetToken}
                    />
                    <div className={styles.formActions}>
                      <a className={styles.secondaryButton} href="#reset-password">
                        {authCopy.setPassword.requestNewLink}
                      </a>
                    </div>
                  </div>
                ) : tokenStatus === "valid" ? (
                  <>
                    <p className={layoutStyles.supporting}>
                      {authCopy.setPassword.supporting}
                    </p>
                    <form className={styles.form} onSubmit={submitSetPassword} noValidate>
                      <AuthErrorAlert
                        id="set-password-form-error"
                        message={setPasswordError}
                      />
                      {field(
                        "password",
                        authCopy.setPassword.passwordLabel,
                        authCopy.setPassword.passwordPlaceholder,
                        "new-password",
                        Lock,
                        {
                          type: "password",
                          signUpPassword: true,
                          hasExternalError: setPasswordBreached,
                          inputRef: passwordInputRef,
                          describedByIds: setPasswordBreached
                            ? ["set-password-form-error", "set-password-checklist"]
                            : ["set-password-checklist"],
                          belowInput: (
                            <PasswordChecklist
                              id="set-password-checklist"
                              password={values.password}
                              showErrors={Boolean(
                                touched.password || setPasswordSubmitAttempted,
                              )}
                              announcement={checklistAnnouncement}
                              announcementId="set-password-checklist-announcement"
                            />
                          ),
                        },
                      )}
                      <div className={styles.formActions}>
                        <button
                          className={styles.submitButton}
                          type="submit"
                          disabled={
                            !setPasswordValid ||
                            setPasswordWait.blocked || setPasswordMutation.isPending ||
                            setPasswordBreached
                          }
                          aria-busy={setPasswordMutation.isPending || undefined}
                        >
                          {authCopy.setPassword.submit}
                        </button>
                      </div>
                    </form>
                  </>
                ) : (
                  <p className={layoutStyles.supporting}>
                    {authCopy.setPassword.supporting}
                  </p>
                )}
              </div>
            ) : null}

            {view === "complete-sign-up" ? (
              <div className={styles.viewEnter}>
                <p className={layoutStyles.supporting}>{authCopy.completeSignUp.supporting}</p>
                <form className={styles.form} onSubmit={submitGoogleComplete} noValidate>
                  <AuthErrorAlert id="google-complete-form-error" message={googleCompleteError} />
                  {field("memberNumber", authCopy.signUp.memberNumberLabel, authCopy.signUp.memberNumberPlaceholder, "off", Hash, {
                    inputMode: "numeric",
                    maxLength: 6,
                    hint: authCopy.signUp.memberNumberHint,
                    inputRef: memberNumberInputRef,
                    hasExternalError: googleCompleteError === authCopy.errors.signUpRefusal,
                    describedByIds: googleCompleteError === authCopy.errors.signUpRefusal
                      ? ["google-complete-form-error"]
                      : undefined,
                  })}
                  <div className={styles.formActions}>
                    <button className={styles.submitButton} type="submit" disabled={!googleCompleteValid || googleCompleteWait.blocked || googleCompleteMutation.isPending} aria-busy={googleCompleteMutation.isPending || undefined}>
                      {authCopy.completeSignUp.submit}
                    </button>
                  </div>
                  <AuthConsent />
                </form>
              </div>
            ) : null}
          </div>
          <AuthSwapLine view={view} />
        </div>
      </section>
    </main>
  );
}
