"use client";

import Image from "next/image";
import { useRef } from "react";
import { authCopy } from "@/content/auth-copy";
import styles from "./auth.module.css";

export const GOOGLE_SIGN_IN_START_PATH = "/api/auth/google/start";

export function navigateToGoogleSignIn(
  navigate: (path: string) => void = (path) => window.location.assign(path),
): void {
  navigate(GOOGLE_SIGN_IN_START_PATH);
}

export function AuthSocialButtons({
  onGoogleClick,
}: {
  onGoogleClick?: () => void;
}) {
  const navigationStarted = useRef(false);

  return (
    <>
      <div className={styles.divider}>
        <span>{authCopy.divider}</span>
      </div>
      <div className={styles.socialButtons}>
        <button
          type="button"
          className={styles.socialButton}
          aria-label={authCopy.googleLabel}
          onClick={() => {
            if (navigationStarted.current) return;
            navigationStarted.current = true;
            if (onGoogleClick) onGoogleClick();
            else navigateToGoogleSignIn();
          }}
        >
          <Image src="/auth/google.svg" alt="" aria-hidden="true" width={24} height={24} />
          <span>{authCopy.googleText}</span>
        </button>
        <button type="button" className={styles.socialButton} aria-label={authCopy.appleLabel}>
          <svg className={styles.appleIcon} aria-hidden="true" viewBox="0 0 24 24">
            <use href="/auth/apple.svg#apple-mark" />
          </svg>
          <span>{authCopy.appleText}</span>
        </button>
      </div>
    </>
  );
}

export function AuthConsent() {
  return (
    <p className={styles.consent}>
      {authCopy.signUp.consentPrefix}
      <a href="/#privacy-policy" target="_blank" rel="noopener" aria-describedby="auth-new-tab">{authCopy.signUp.privacy}</a>
      {authCopy.signUp.consentMiddle}
      <a href="/#terms-of-service" target="_blank" rel="noopener" aria-describedby="auth-new-tab">{authCopy.signUp.terms}</a>
      {authCopy.signUp.consentSuffix}
      <span id="auth-new-tab" className={styles.assistiveText}>{authCopy.opensInNewTab}</span>
    </p>
  );
}

export function AuthSwapLine({
  view,
}: {
  view: "sign-in" | "sign-up" | "reset-password" | "set-password" | "complete-sign-up";
}) {
  if (view === "reset-password" || view === "set-password" || view === "complete-sign-up") {
    return <div className={styles.swapLine}><a href="#sign-in">{authCopy.resetPassword.back}</a></div>;
  }
  const copy = view === "sign-in" ? authCopy.signIn : authCopy.signUp;
  const target = view === "sign-in" ? "#sign-up" : "#sign-in";
  return (
    <div className={styles.swapLine}>
      {copy.swapLead}<a href={target}>{copy.swapLink}</a>
    </div>
  );
}
