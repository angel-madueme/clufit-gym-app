import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/get-current-user";
import { getVerificationResendAfter } from "@/server/auth/verify-email";
import { HomeShell } from "./home-shell";
import { HomeProviders } from "./providers";

export const metadata: Metadata = {
  title: "Home",
};

export const dynamic = "force-dynamic";

/**
 * Signed-in /home placeholder entry point (PRD FR-2, FR-3, FR-9).
 * Unauthenticated or invalid sessions redirect to /auth#sign-in. No member records are loaded.
 */
export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/auth#sign-in");
  }

  const initialResendAfterIso = user.emailVerified
    ? null
    : await getVerificationResendAfter(user.userId);

  return (
    <HomeProviders>
      <HomeShell
        email={user.email}
        emailVerified={user.emailVerified}
        initialResendAfterIso={initialResendAfterIso}
      />
    </HomeProviders>
  );
}
