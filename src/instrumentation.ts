import { getMemberClaimSwitch } from "./server/env";

/** Next.js startup hook: reject unsafe claim configuration before serving requests. */
export async function register(): Promise<void> {
  getMemberClaimSwitch();
}
