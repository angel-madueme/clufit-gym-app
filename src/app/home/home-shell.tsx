"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSnackbar } from "@/app/components/snackbar-provider";
import { authCopy } from "@/content/auth-copy";
import styles from "./home-shell.module.css";

const VerificationModal = dynamic(
  () =>
    import("./verification-modal").then(
      (module) => module.VerificationModal,
    ),
  { ssr: false },
);

interface HomeShellProps {
  email: string;
  emailVerified: boolean;
  initialResendAfterIso: string | null;
}

/**
 * Minimal /home placeholder shell for signed-in members.
 * Shows no member data; surfaces an unverified banner and dynamically loads the verification dialog on tap.
 */
export function HomeShell({
  email,
  emailVerified,
  initialResendAfterIso,
}: HomeShellProps) {
  const router = useRouter();
  const { showSnackbar } = useSnackbar();
  const bannerButtonRef = useRef<HTMLButtonElement>(null);

  const [verifiedLocally, setVerifiedLocally] = useState(false);
  const verified = emailVerified || verifiedLocally;
  const [modalMounted, setModalMounted] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (wasOpenRef.current && !modalOpen && !verified) {
      bannerButtonRef.current?.focus();
    }
    wasOpenRef.current = modalOpen;
  }, [modalOpen, verified]);

  const handleOpenModal = useCallback(() => {
    setModalMounted(true);
    setModalOpen(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setModalOpen(false);
  }, []);

  const handleModalClosed = useCallback(() => {
    setModalMounted(false);
  }, []);

  const handleVerified = useCallback(() => {
    setModalOpen(false);
    setVerifiedLocally(true);
    showSnackbar(authCopy.snackbar.verifySuccess);
    router.refresh();
  }, [router, showSnackbar]);

  return (
    <div className={styles.page}>
      <main
        className={styles.inner}
        inert={modalOpen || undefined}
        aria-hidden={modalOpen || undefined}
      >
        <h1 className={styles.visuallyHidden}>Home</h1>

        {!verified ? (
          <section className={styles.banner} aria-label={authCopy.verifyBanner.button}>
            <p className={styles.bannerText}>{authCopy.verifyBanner.text}</p>
            <button
              ref={bannerButtonRef}
              type="button"
              className={styles.bannerButton}
              onClick={handleOpenModal}
            >
              {authCopy.verifyBanner.button}
            </button>
          </section>
        ) : null}
      </main>

      {modalMounted ? (
        <VerificationModal
          isOpen={modalOpen}
          email={email}
          initialResendAfterIso={initialResendAfterIso}
          onClose={handleCloseModal}
          onClosed={handleModalClosed}
          onVerified={handleVerified}
        />
      ) : null}
    </div>
  );
}
