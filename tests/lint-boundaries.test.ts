// no database
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const lint = new ESLint();
beforeAll(async () => { await lint.calculateConfigForFile("src/app/auth/boundary-fixture.ts"); }, 60000);
async function errors(code: string, filePath: string) {
  return (await lint.lintText(code, {filePath}))[0]!.messages.filter(m => m.severity === 2);
}

describe("PRD 8.3 boundaries", () => {
  it.each(["@/server/db/client", "../../server/db/client", "@/generated/prisma/client", "../../generated/prisma/client", "@prisma/client"])("rejects %s outside server code", async source => {
    expect((await errors('import { PrismaClient } from "'+source+'"; export {PrismaClient};', "src/app/auth/boundary-fixture.ts")).some(m=>m.ruleId==="no-restricted-imports")).toBe(true);
  });
  it("permits database imports inside the server boundary", async () => {
    expect(await errors('import { PrismaClient } from "@/generated/prisma/client"; export {PrismaClient};', "src/server/auth/boundary-fixture.ts")).toHaveLength(0);
  });
  it.each(["Member","User","Session","EmailVerificationCode","PasswordResetToken","OAuthIdentity","MemberSignupAttempt","CheckIn","LedgerEntry","Payment","PaymentAttempt","MembershipChange","QuestionLog","PrivateAccessLog","WrongAnswerReport","Handoff"])("rejects private model %s in retrieval", async model => {
    expect((await errors('export const query = "SELECT * FROM '+model+'";', "src/server/retrieval/boundary-fixture.ts")).some(m=>m.ruleId==="clufit/no-private-models")).toBe(true);
  });
  it("rejects importing private readers in retrieval", async () => {
    expect((await errors('export * from "../private/records";', "src/server/retrieval/boundary-fixture.ts")).some(m=>m.ruleId==="no-restricted-imports")).toBe(true);
  });
  it.each(["create","update"])("rejects cardChunk.%s", async method => {
    expect((await errors('export const write = db => db.cardChunk.'+method+'({});', "src/server/retrieval/boundary-fixture.ts")).some(m=>m.ruleId==="clufit/no-card-chunk-writes")).toBe(true);
  });
  it("rejects named private model imports, re-exports and dynamic database imports", async () => {
    for(const code of ['import type { Member } from "./models"; export type {Member};','export * from "@/server/db/client";','export const load = () => import("@/generated/prisma/client");']) {
      expect((await errors(code,"src/app/auth/boundary-fixture.ts")).some(m=>["no-restricted-imports","clufit/no-dynamic-database-imports"].includes(m.ruleId??""))).toBe(true);
    }
  });

  it("rejects dynamic imports of private readers in retrieval", async () => {
    expect((await errors('export const read = () => import("../private/records");',"src/server/retrieval/boundary-fixture.ts")).some(m=>m.ruleId==="clufit/no-dynamic-private-imports")).toBe(true);
  });

  it("rejects computed private delegates in retrieval", async () => {
    expect((await errors('export const read = db => db["member"].findMany();',"src/server/retrieval/boundary-fixture.ts")).some(m=>m.ruleId==="clufit/no-private-models")).toBe(true);
  });

});
