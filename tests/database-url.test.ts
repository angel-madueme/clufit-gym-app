// no database
import { describe, expect, it } from "vitest";
import { getDatabaseUrl } from "@/server/env";
import { readFileSync } from "node:fs";

describe("Database environment boundary", () => {
  it("validates PostgreSQL URLs without leaking invalid values", () => {
    const url="postgresql://fake:fake@localhost:5432/clufit";
    expect(getDatabaseUrl({DATABASE_URL:url})).toBe(url);
    for(const value of [undefined,"", "https://private-host/secret", "postgresql://host"]) {
      let error: unknown;
      try {getDatabaseUrl({DATABASE_URL:value});} catch(caught) {error=caught;}
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toContain("DATABASE_URL");
      if(value) expect((error as Error).message).not.toContain(value);
    }
  });
  it("keeps runtime reads in server env and Prisma CLI on DIRECT_URL", () => {
    const db=readFileSync("src/server/db/client.ts","utf8");
    expect(db).toContain("getDatabaseUrl()");
    expect(db).not.toContain("process.env.DATABASE_URL");
    expect(readFileSync("prisma.config.ts","utf8")).toContain('env("DIRECT_URL")');
  });
  it("uses a fixed seed failure message without executing the seed", () => {
    const source=readFileSync("prisma/seed.ts","utf8");
    expect(source).toContain('console.error("Seed failed.")');
    expect(source).not.toContain("error.message");
  });
});
