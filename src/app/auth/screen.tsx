"use client";

import {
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
import { AuthConsent, AuthSocialButtons, AuthSwapLine } from "./auth-extras";
import layoutStyles from "./auth-layout.module.css";
import {
  emailError,
  fieldError,
  sanitizeDigits,
  type AuthFieldName,
} from "./validation";
import styles from "./auth.module.css";

type AuthView = "sign-in" | "sign-up" | "verify-email" | "reset-password";
type FieldValues = Record<AuthFieldName, string>;

const INITIAL_VALUES: FieldValues = {
  fullName: "",
  email: "",
  phone: "",
  memberNumber: "",
  password: "",
  verificationCode: "",
};

function viewFromHash(hash: string): AuthView | undefined {
  const value = hash.slice(1);
  return value === "sign-in" || value === "sign-up" || value === "verify-email" || value === "reset-password"
    ? value
    : undefined;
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
  const headingRef = useRef<HTMLHeadingElement>(null);

  const resolveLocation = useCallback(() => {
    const nextView = viewFromHash(window.location.hash);
    setHashResolved(true);
    setValues(INITIAL_VALUES);
    setTouched({});
    setEmailStarted(false);
    setPasswordVisible(false);
    setComplete(false);
    setResendCooldown(0);
    if (!nextView) {
      window.history.replaceState(null, "", `${window.location.pathname}#sign-in`);
      setView("sign-in");
      return;
    }
    setView(nextView);
  }, []);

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

  const navigateTo = useCallback((nextView: AuthView) => {
    window.location.hash = nextView;
  }, []);

  const updateValue = (field: AuthFieldName, value: string) => {
    let cleanValue = value;
    if (field === "memberNumber" || field === "verificationCode") {
      cleanValue = sanitizeDigits(value, 6);
    }
    setValues((current) => ({ ...current, [field]: cleanValue }));
    if (field === "email") setEmailStarted(true);
  };

  const markTouched = (field: AuthFieldName) => {
    setTouched((current) => ({ ...current, [field]: true }));
  };

  const onBlur = (field: AuthFieldName) => () => {
    markTouched(field);
  };

  const errorFor = (field: AuthFieldName, signUpPassword = false) => {
    const value = values[field];
    if (field === "email") {
      return emailStarted || touched.email ? emailError(value) : undefined;
    }
    if (!touched[field]) return undefined;
    if (field === "password" && !signUpPassword) {
      return value ? undefined : authCopy.errors.passwordRequired;
    }
    return fieldError(field, value);
  };

  const isValid = (fields: AuthFieldName[], signUp = false) =>
    fields.every((field) => {
      const value = values[field];
      if (field === "password" && !signUp) return value.length > 0;
      return fieldError(field, value) === undefined;
    });

  const signInValid = isValid(["email", "password"]);
  const signUpValid = isValid(
    ["fullName", "email", "phone", "memberNumber", "password"],
    true
  );
  const codeValid = isValid(["verificationCode"]);
  const resetValid = isValid(["email"]);

  const submitSignIn = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signInValid) return;
  };

  const submitSignUp = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (signUpValid) navigateTo("verify-email");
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
    autoComplete: "name" | "email" | "tel" | "new-password" | "current-password" | "one-time-code" | "off",
    Icon: typeof Mail,
    options: {
      type?: string;
      maxLength?: number;
      inputMode?: "text" | "email" | "tel" | "numeric";
      signUpPassword?: boolean;
      hint?: string;
      labelAction?: ReactNode;
    } = {}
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

  const currentTitle = view === "sign-in"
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
                  <button className={styles.submitButton} type="submit" disabled={!signUpValid}>{authCopy.signUp.submit}</button>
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
