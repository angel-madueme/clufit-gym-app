import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { purgeExpiredAccounts } from "@/server/auth/purge-accounts";
import { getCronSecret } from "@/server/env";

// Scheduling waits for hosting decision (PRD Q-3); no scheduler config yet.

function hasValidCronAuthorization(headerValue: string | null): boolean {
  if (!headerValue) {
    return false;
  }

  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  if (!match) {
    return false;
  }

  let expectedSecret: string;
  try {
    expectedSecret = getCronSecret();
  } catch (error: unknown) {
    void error;
    return false;
  }

  const provided = Buffer.from(match[1], "utf8");
  const expected = Buffer.from(expectedSecret, "utf8");
  const maxLength = Math.max(provided.length, expected.length, 1);

  const paddedProvided = Buffer.alloc(maxLength);
  const paddedExpected = Buffer.alloc(maxLength);
  provided.copy(paddedProvided);
  expected.copy(paddedExpected);

  return (
    timingSafeEqual(paddedProvided, paddedExpected) &&
    provided.length === expected.length
  );
}

/**
 * Protected daily purge endpoint for expired scheduled-deletion accounts.
 * Requires Authorization: Bearer <CRON_SECRET> and returns counts only.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!hasValidCronAuthorization(request.headers.get("authorization"))) {
    console.info("[cron] purge-accounts outcome=UNAUTHORIZED");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const counts = await purgeExpiredAccounts();
    return NextResponse.json({ ok: true, ...counts }, { status: 200 });
  } catch (error: unknown) {
    void error;
    console.error("[cron] purge-accounts outcome=INTERNAL_ERROR");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
