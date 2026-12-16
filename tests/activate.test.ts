// no database
import { describe, expect, it, vi } from "vitest";
import type { NextConfig } from "next";
import * as route from "@/app/activate/route";

const handlers: readonly [string, (request: Request) => Response][] = [
  ["GET", route.GET],
  ["HEAD", route.HEAD],
];

describe("Legacy activation address", () => {
  it.each(handlers)("permanently redirects %s to auth without carrying query strings or a hash", async (method, handler) => {
    const request = new Request(
      "https://clufit.example/activate?token=fake-old-token&next=%2Fowner&code=123456#privacy-policy",
      { method },
    );
    const response = handler(request);
    const location = response.headers.get("Location");
    expect(response.status).toBe(308);
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    // A present but empty fragment suppresses HTTP redirect fragment inheritance.
    expect(location).toBe("/auth#");
    const destination = new URL(location!, request.url);
    expect(destination.pathname).toBe("/auth");
    expect(destination.search).toBe("");
    expect(destination.hash).toBe("");
    expect(response.body).toBeNull();
    expect(await response.text()).toBe("");
  });

  it("retains the no-referrer policy on the auth route", async () => {
    const { default: nextConfig } = await vi.importActual<{ default: NextConfig }>("../next.config.mjs");
    const headers = await nextConfig.headers!();
    expect(headers).toEqual(expect.arrayContaining([
      expect.objectContaining({
        source: "/auth",
        headers: expect.arrayContaining([
          { key: "Referrer-Policy", value: "no-referrer" },
        ]),
      }),
    ]));
  });

  it("exports only GET and HEAD handlers", () => {
    expect(Object.keys(route).sort()).toEqual(["GET", "HEAD"]);
  });
});
