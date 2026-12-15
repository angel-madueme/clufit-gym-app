"use client";

import { useMutation } from "@tanstack/react-query";
import {
  CircleAlert,
  Hash,
  Lock,
  Mail,
  Phone,
  UserRound,
} from "lucide-react";
import {
  type FormEvent,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { SiteWordmark } from "@/app/(marketing)/site-wordmark";
import { authCopy } from "@/content/auth-copy";
import { AuthField } from "./auth-field";
import fieldStyles from "./auth-field.module.css";
import { AuthConsent, AuthSocialButtons, AuthSwapLine } from "./auth-extras";
import layoutStyles from "./auth-layout.module.css";
import {
  emailError,
  fieldError,
  sanitizeDigits,
  viewFromHash,
  type AuthFieldName,
  type AuthView,
} from "./validation";
import styles from "./auth.module.css";

type FieldValues = Record<AuthFieldName, string>;
const INITIAL_VALUES: FieldValues = {
  fullName: "",
  email: "",
  phone: "",
  memberNumber: "",
  password: "",
  verificationCode: "",
};

interface SignUpPayload {
  fullName: string;
  email: string;
  phone: string;
  memberNumber: string;
  password: string;
}

export function AuthScreen() {
  const [view, setView] = useState<AuthView>("sign-in");
  const [hashResolved, setHashResolved] = useState(false);
  const [values, setValues] = useState<FieldValues>(INITIAL_VALUES);
  const [touched, setTouched] = useState<Partial<Record<AuthFieldName, boolean>>>({});
  const [emailStarted, setEmailStarted] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [complete, setComplete] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [signUpError, setSignUpError] = useState<string | undefined>(undefined);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const navigateTo = useCallback((nextView: AuthView) => {
    window.location.hash = nextView;
  }, []);

  const signUpMutation = useMutation({
    mutationFn: async (payload: SignUpPayload) => {
      const response = await fetch("/api/auth/sign-up", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;

      if (!response.ok) {
        throw new Error(body?.error ?? authCopy.errors.signUpRefusal);
      }

      return body;
    },
    onSuccess: () => {
      setSignUpError(undefined);
      navigateTo("verify-email");
    },
    onError: (error) => {
      setSignUpError(
        error instanceof Error ? error.message : authCopy.errors.signUpRefusal,
      );
    },
  });

  const { reset: resetSignUpMutation } = signUpMutation;

  const resolveLocation = useCallback(() => {
    const nextView = viewFromHash(window.location.hash);
    setHashResolved(true);
    setValues(INITIAL_VALUES);
    setTouched({});
    setEmailStarted(false);
    setPasswordVisible(false);
    setComplete(false);
    setResendCooldown(0);
    setSignUpError(undefined);
    resetSignUpMutation();
    if (!nextView) {
      window.history.replaceState(null, "", `${window.location.pathname}#sign-in`);
      setView("sign-in");
      return;
    }
    setView(nextView);
  }, [resetSignUpMutation]);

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

  useEffect(() => {
    if (resendCooldown === 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((remaining) => Math.max(remaining - 1, 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const updateValue = (field: AuthFieldName, value: string) => {
    let cleanValue = value;
    if (field === "memberNumber" || field === "verificationCode") {
      cleanValue = sanitizeDigits(value, 6);
    }
    setValues((current) => ({ ...current, [field]: cleanValue }));
    if (field === "email") setEmailStarted(true);
    if (signUpError) {
      setSignUpError(undefined);
    }
  };

  const onBlur = (field: AuthFieldName) => () => {
    setTouched((current) => ({ ...current, [field]: true }));
  };

  const validate = (field: AuthFieldName, signUpPassword = false) => {
    return fieldError(field, values[field], true, { signUpPassword });
  };

  const errorFor = (field: AuthFieldName, signUpPassword = false) => {
    if (field === "email") {
      return emailStarted || touched.email ? emailError(values.email) : undefined;
    }
    if (!touched[field]) return undefined;
    return validate(field, signUpPassword);
  };

  const isValid = (fields: AuthFieldName[], signUp = false) =>
    fields.every((field) => validate(field, signUp) === undefined);

  const signInValid = isValid(["email", "password"]);
  const signUpValid = isValid(
    ["fullName", "email", "phone", "memberNumber", "password"],
    true,
  );
  const codeValid = isValid(["verificationCode"]);
  const resetValid = isValid(["email"]);

  const submitSignIn = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signInValid) return;
  };

  const submitSignUp = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signUpValid || signUpMutation.isPending) return;
    setSignUpError(undefined);
    signUpMutation.mutate({
      fullName: values.fullName,
      email: values.email,
      phone: values.phone,
      memberNumber: values.memberNumber,
      password: values.password,
    });
  };

  const submitVerify = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (codeValid) setComplete(true);
  };

  const submitReset = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (resetValid) setComplete(true);
  };

  const field = (
    name: AuthFieldName,
    label: string,
    placeholder: string,
    autoComplete:
      | "name"
      | "email"
      | "tel"
      | "new-password"
      | "current-password"
      | "one-time-code"
      | "off",
    Icon: typeof Mail,
    options: {
      type?: string;
      maxLength?: number;
      inputMode?: "text" | "email" | "tel" | "numeric";
      signUpPassword?: boolean;
      hint?: string;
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
      inputMode={options.inputMode}
      maxLength={options.maxLength}
      type={options.type}
      onChange={(value) => updateValue(name, value)}
      onBlur={onBlur(name)}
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
        : view === "verify-email"
          ? authCopy.verifyEmail.title
          : authCopy.resetPassword.title;

  const resend = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (resendCooldown === 0) setResendCooldown(30);
  };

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
                  {field("email", authCopy.signIn.emailLabel, authCopy.signIn.emailPlaceholder, "email", Mail, { type: "email", inputMode: "email" })}
                  {field("password", authCopy.signIn.passwordLabel, authCopy.signIn.passwordPlaceholder, "current-password", Lock, { type: "password", labelAction: <a className={styles.textLink} href="#reset-password">{authCopy.signIn.forgotPassword}</a> })}
                  <button className={styles.submitButton} type="submit" disabled={!signInValid}>{authCopy.signIn.submit}</button>
                </form>
                <AuthSocialButtons />
              </>
            ) : null}

            {view === "sign-up" ? (
              <>
                <p className={layoutStyles.supporting}>{authCopy.signUp.supporting}</p>
                <form className={styles.form} onSubmit={submitSignUp} noValidate>
                  {field("fullName", authCopy.signUp.fullNameLabel, authCopy.signUp.fullNamePlaceholder, "name", UserRound)}
                  {field("email", authCopy.signUp.emailLabel, authCopy.signUp.emailPlaceholder, "email", Mail, { type: "email", inputMode: "email" })}
                  {field("phone", authCopy.signUp.phoneLabel, authCopy.signUp.phonePlaceholder, "tel", Phone, { type: "tel", inputMode: "tel" })}
                  {field("memberNumber", authCopy.signUp.memberNumberLabel, authCopy.signUp.memberNumberPlaceholder, "off", Hash, { inputMode: "numeric", maxLength: 6, hint: authCopy.signUp.memberNumberHint })}
                  {field("password", authCopy.signUp.passwordLabel, authCopy.signUp.passwordPlaceholder, "new-password", Lock, { type: "password", signUpPassword: true, hint: values.password ? authCopy.signUp.passwordHint : undefined })}
                  <p
                    id="sign-up-form-error"
                    className={styles.formError}
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                  >
                    {signUpError ? (
                      <>
                        <span className={fieldStyles.errorIconSlot} aria-hidden="true">
                          <CircleAlert className={fieldStyles.errorIcon} />
                        </span>
                        <span>{signUpError}</span>
                      </>
                    ) : null}
                  </p>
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

            {view === "verify-email" ? (
              <>
                <p className={layoutStyles.supporting}>{authCopy.verifyEmail.supporting}</p>
                {complete ? (
                  <p className={styles.confirmation} role="status">{authCopy.verifyEmail.verified}</p>
                ) : (
                  <>
                    <form className={styles.form} onSubmit={submitVerify} noValidate>
                      {field("verificationCode", authCopy.verifyEmail.codeLabel, authCopy.verifyEmail.codePlaceholder, "one-time-code", Hash, { inputMode: "numeric", maxLength: 6 })}
                      <button className={styles.submitButton} type="submit" disabled={!codeValid}>{authCopy.verifyEmail.submit}</button>
                    </form>
                    <a
                      className={`${styles.textLink} ${resendCooldown > 0 ? styles.linkDisabled : ""}`}
                      href="#verify-email"
                      aria-disabled={resendCooldown > 0}
                      onClick={resend}
                    >
                      {authCopy.verifyEmail.resend}
                    </a>
                  </>
                )}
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
          {view !== "verify-email" ? <AuthSwapLine view={view} /> : null}
        </div>
      </section>
    </main>
  );
}
