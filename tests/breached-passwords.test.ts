// no database
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isPasswordBreached } from "@/server/auth/breached-passwords";

describe("Pwned Passwords range check", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Sends only the 5-char SHA-1 prefix with Add-Padding, trims ends, and matches positive counts only", async () => {
    const password = "Password123";
    const fullHash = createHash("sha1")
      .update(password, "utf8")
      .digest("hex")
      .toUpperCase();
    const prefix = fullHash.slice(0, 5);
    const suffix = fullHash.slice(5);

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        `00000000000000000000000000000000000:0\n${suffix}:42\n`,
        { status: 200 },
      ),
    );

    const breached = await isPasswordBreached(`  ${password}  `, fetchMock);

    expect(breached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${prefix}`);
    expect(String(url)).not.toContain(suffix);
    expect(String(url)).not.toContain(password);
    expect((init?.headers as Record<string, string>)["Add-Padding"]).toBe("true");

    const paddingOnlyFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(`${suffix}:0\n`, { status: 200 }),
    );
    await expect(isPasswordBreached(password, paddingOnlyFetch)).resolves.toBe(
      false,
    );
  });

  it("Fails open on network failure or HTTP error and logs no password details", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const secretPassword = "UniqueSafePassword99!";
    const digest = createHash("sha1")
      .update(secretPassword, "utf8")
      .digest("hex")
      .toUpperCase();

    const failingFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error(`Timeout fetching ${digest}`));
    await expect(isPasswordBreached(secretPassword, failingFetch)).resolves.toBe(
      false,
    );

    const errorStatusFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }));
    await expect(
      isPasswordBreached(secretPassword, errorStatusFetch),
    ).resolves.toBe(false);

    const warnOutput = warnSpy.mock.calls.flat().join(" ");
    expect(warnOutput).toContain("failing open");
    expect(warnOutput).not.toContain(secretPassword);
    expect(warnOutput).not.toContain(digest);
    expect(warnOutput).not.toContain(digest.slice(0, 5));
  });
});
