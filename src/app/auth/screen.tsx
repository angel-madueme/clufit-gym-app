"use client";

import { useMutation } from "@tanstack/react-query";
import { Hash, Lock, Mail, Phone, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { SiteWordmark } from "@/app/(marketing)/site-wordmark";
import { authCopy } from "@/content/auth-copy";
import { AuthField } from "./auth-field";
import { AuthConsent, AuthSocialButtons, AuthSwapLine } from "./auth-extras";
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

type FieldValues = Record<
  "fullName" | "email" | "phone" | "memberNumber" | "password",
  string
>;
const INITIAL_VALUES: FieldValues = {
  fullName: "",
  email: "",
  phone: "",
  memberNumber: "",
  password: "",
};

interface SignUpPayload {
  fullName: string;
  email: string;
  phone: string;
  memberNumber: string;
  password: string;
}

export interface SignUpErrorTarget {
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
 * BREACHED_PASSWORD targets the password field below the checklist,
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
  const router = useRouter();
  const [view, setView] = useState<AuthView>("sign-in");
  const [hashResolved, setHashResolved] = useState(false);
  const [values, setValues] = useState<FieldValues>(INITIAL_VALUES);
  const [touched, setTouched] = useState<Partial<Record<AuthFieldName, boolean>>>({});
  const [emailStarted, setEmailStarted] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [complete, setComplete] = useState(false);
  const [signInError, setSignInError] = useState<string | undefined>(undefined);
  const [signUpError, setSignUpError] = useState<string | undefined>(undefined);
  const [passwordServerError, setPasswordServerError] = useState<string | undefined>(
    undefined,
  );
  const [signUpSubmitAttempted, setSignUpSubmitAttempted] = useState(false);
  const [checklistAnnouncement, setChecklistAnnouncement] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);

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
      setPasswordServerError(undefined);
      router.push("/home");
    },
    onError: (error) => {
      if (error instanceof SignUpRequestError && error.target === "password") {
        setSignUpError(undefined);
        setPasswordServerError(error.message);
      } else {
        setPasswordServerError(undefined);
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

  const { reset: resetSignInMutation } = signInMutation;
  const { reset: resetSignUpMutation } = signUpMutation;

  const resolveLocation = useCallback(() => {
    const nextView = viewFromHash(window.location.hash);
    setHashResolved(true);
    setValues(INITIAL_VALUES);
    setTouched({});
    setEmailStarted(false);
    setPasswordVisible(false);
    setComplete(false);
    setSignInError(undefined);
    setSignUpError(undefined);
    setPasswordServerError(undefined);
    setSignUpSubmitAttempted(false);
    setChecklistAnnouncement("");
    resetSignInMutation();
    resetSignUpMutation();
    if (!nextView) {
      window.history.replaceState(null, "", `${window.location.pathname}#sign-in`);
      setView("sign-in");
      return;
    }
    setView(nextView);
  }, [resetSignInMutation, resetSignUpMutation]);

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
      setPasswordServerError(undefined);
      setChecklistAnnouncement("");
    }
    if (signInError) {
      setSignInError(undefined);
    }
    if (signUpError) {
      setSignUpError(undefined);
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
    if (field === "password" && signUpPassword && passwordServerError) {
      return passwordServerError;
    }
    if (!touched[field]) return undefined;
    return validate(field, signUpPassword);
  };

  const isValid = (fields: Array<keyof FieldValues>, signUp = false) =>
    fields.every((field) => validate(field, signUp) === undefined);

  const signInValid = isValid(["email", "password"]);
  const signUpValid = isValid(
    ["fullName", "email", "phone", "memberNumber", "password"],
    true,
  );
  const resetValid = isValid(["email"]);

  const submitSignIn = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signInValid || signInMutation.isPending) return;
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
    if (signUpMutation.isPending) return;
    setSignUpError(undefined);
    setPasswordServerError(undefined);
    signUpMutation.mutate({
      fullName: values.fullName,
      email: values.email,
      phone: values.phone,
      memberNumber: values.memberNumber,
      password: values.password,
    });
  };

  const submitReset = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (resetValid) setComplete(true);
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
                  {field("password", authCopy.signIn.passwordLabel, authCopy.signIn.passwordPlaceholder, "current-password", Lock, { type: "password", labelAction: <a className={styles.textLink} href="#reset-password">{authCopy.signIn.forgotPassword}</a> })}
                  <button
                    className={styles.submitButton}
                    type="submit"
                    disabled={!signInValid || signInMutation.isPending}
                    aria-busy={signInMutation.isPending || undefined}
                  >
                    {authCopy.signIn.submit}
                  </button>
                </form>
                <AuthSocialButtons />
              </>
            ) : null}

            {view === "sign-up" ? (
              <>
                <p className={layoutStyles.supporting}>{authCopy.signUp.supporting}</p>
                <form className={styles.form} onSubmit={submitSignUp} noValidate>
                  <AuthErrorAlert id="sign-up-form-error" message={signUpError} />
                  {field("fullName", authCopy.signUp.fullNameLabel, authCopy.signUp.fullNamePlaceholder, "name", UserRound)}
                  {field("email", authCopy.signUp.emailLabel, authCopy.signUp.emailPlaceholder, "email", Mail, { type: "email", inputMode: "email" })}
                  {field("phone", authCopy.signUp.phoneLabel, authCopy.signUp.phonePlaceholder, "tel", Phone, { type: "tel", inputMode: "tel" })}
                  {field("memberNumber", authCopy.signUp.memberNumberLabel, authCopy.signUp.memberNumberPlaceholder, "off", Hash, { inputMode: "numeric", maxLength: 6, hint: authCopy.signUp.memberNumberHint })}
                  {field("password", authCopy.signUp.passwordLabel, authCopy.signUp.passwordPlaceholder, "new-password", Lock, {
                    type: "password",
                    signUpPassword: true,
                    describedByIds: ["password-checklist"],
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
                  <button
                    className={styles.submitButton}
                    type="submit"
                    disabled={!signUpValid || signUpMutation.isPending}
                    aria-busy={signUpMutation.isPending || undefined}
                  >
                    {authCopy.signUp.submit}
                  </button>
                </form>
                <AuthConsent />
                <AuthSocialButtons />
              </>
            ) : null}

            {view === "reset-password" ? (
              <>
                <p className={layoutStyles.supporting}>{authCopy.resetPassword.supporting}</p>
                {complete ? (
                  <p className={styles.confirmation} role="status">{authCopy.resetPassword.confirmation}</p>
                ) : (
                  <form className={styles.form} onSubmit={submitReset} noValidate>
                    {field("email", authCopy.resetPassword.emailLabel, authCopy.resetPassword.emailPlaceholder, "email", Mail, { type: "email", inputMode: "email" })}
                    <button className={styles.submitButton} type="submit" disabled={!resetValid}>{authCopy.resetPassword.submit}</button>
                  </form>
                )}
              </>
            ) : null}
          </div>
          <AuthSwapLine view={view} />
        </div>
      </section>
    </main>
  );
}
