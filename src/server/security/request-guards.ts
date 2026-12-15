import "server-only";
import { getServerEnv } from "@/server/env";

/** Checks that the browser Origin matches the configured APP_URL origin on mutating requests. */
export function hasValidOrigin(request: Request): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return false;
  }
  try {
    return (
      new URL(originHeader).origin === new URL(getServerEnv().APP_URL).origin
    );
  } catch (error: unknown) {
    void error;
    return false;
  }
}

/** Checks that a request declares application/json content type. */
export function hasJsonContentType(request: Request): boolean {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  return contentType.includes("application/json");
}
