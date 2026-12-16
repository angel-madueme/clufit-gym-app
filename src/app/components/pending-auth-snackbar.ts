let pendingAuthSnackbar: string | null = null;

/**
 * Stores a one-shot status message in memory across client route navigation
 * to /auth#sign-in without exposing anything in the URL or browser storage.
 */
export function setPendingAuthSnackbar(message: string): void {
  pendingAuthSnackbar = message;
}

/**
 * Returns and clears any pending one-shot /auth snack bar message.
 */
export function consumePendingAuthSnackbar(): string | null {
  const next = pendingAuthSnackbar;
  pendingAuthSnackbar = null;
  return next;
}
