"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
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

const DeleteAccountModal = dynamic(
  () =>
    import("./delete-account-modal").then(
      (module) => module.DeleteAccountModal,
    ),
  { ssr: false },
);

interface HomeShellProps {
  email: string;
  emailVerified: boolean;
}

/**
 * Minimal /home placeholder shell for signed-in members.
 * Shows no member data; surfaces an unverified banner and dynamically loads the verification dialog on tap.
 */
export function HomeShell({ email, emailVerified }: HomeShellProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { showSnackbar } = useSnackbar();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const bannerButtonRef = useRef<HTMLButtonElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);

  const signOutMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        throw new Error("Sign out failed.");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.clear();
      router.push("/auth#sign-in");
    },
  });

  const [verifiedLocally, setVerifiedLocally] = useState(false);
  const verified = emailVerified || verifiedLocally;
  const [modalMounted, setModalMounted] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteModalMounted, setDeleteModalMounted] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [backgroundInert, setBackgroundInert] = useState(false);
  const wasOpenRef = useRef(false);
  const wasDeleteOpenRef = useRef(false);

  useEffect(() => {
    if (wasOpenRef.current && !modalOpen && !backgroundInert) {
      if (verified) headingRef.current?.focus();
      else bannerButtonRef.current?.focus();
    }
    wasOpenRef.current = modalOpen;
  }, [modalOpen, backgroundInert, verified]);

  useEffect(() => {
    if (wasDeleteOpenRef.current && !deleteModalOpen && !backgroundInert) {
      deleteButtonRef.current?.focus();
    }
    wasDeleteOpenRef.current = deleteModalOpen;
  }, [deleteModalOpen, backgroundInert]);

  const handleOpenModal = useCallback(() => {
    setModalMounted(true);
    setModalOpen(true);
  }, []);

  const handleOpenDeleteModal = useCallback(() => {
    setDeleteModalMounted(true);
    setDeleteModalOpen(true);
  }, []);

  const handleDialogFocusEntered = useCallback(() => {
    setBackgroundInert(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setBackgroundInert(false);
    setModalOpen(false);
  }, []);

  const handleCloseDeleteModal = useCallback(() => {
    setBackgroundInert(false);
    setDeleteModalOpen(false);
  }, []);

  const handleModalClosed = useCallback(() => {
    setBackgroundInert(false);
    setModalMounted(false);
  }, []);

  const handleDeleteModalClosed = useCallback(() => {
    setBackgroundInert(false);
    setDeleteModalMounted(false);
  }, []);

  const handleVerified = useCallback(() => {
    setBackgroundInert(false);
    setModalOpen(false);
    setVerifiedLocally(true);
    showSnackbar(authCopy.snackbar.verifySuccess);
    router.refresh();
  }, [router, showSnackbar]);

  return (
    <div className={styles.page}>
      <main
        className={styles.inner}
        inert={backgroundInert || undefined}
      >
        <h1 ref={headingRef} tabIndex={-1} className={styles.visuallyHidden}>{authCopy.home.title}</h1>

        <div className={styles.topBar}>
          <button
            ref={deleteButtonRef}
            type="button"
            className={styles.deleteAccountButton}
            disabled={signOutMutation.isPending}
            onClick={handleOpenDeleteModal}
          >
            {authCopy.deleteAccount.button}
          </button>
          <button
            type="button"
            className={styles.signOutButton}
            disabled={signOutMutation.isPending}
            aria-busy={signOutMutation.isPending || undefined}
            onClick={() => signOutMutation.mutate()}
          >
            {authCopy.signOut.button}
          </button>
        </div>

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
          onFocusEntered={handleDialogFocusEntered}
          onClose={handleCloseModal}
          onClosed={handleModalClosed}
          onVerified={handleVerified}
        />
      ) : null}

      {deleteModalMounted ? (
        <DeleteAccountModal
          email={email}
          isOpen={deleteModalOpen}
          onFocusEntered={handleDialogFocusEntered}
          onClose={handleCloseDeleteModal}
          onClosed={handleDeleteModalClosed}
        />
      ) : null}
    </div>
  );
}
