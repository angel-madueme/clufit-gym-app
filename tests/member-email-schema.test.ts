// no database
import {readFileSync} from "node:fs";
import {it,expect} from "vitest";
it("adds optional unique gym member email without changing the gym phone",()=>{
  const schema=readFileSync("prisma/schema.prisma","utf8");
  const member=schema.match(/model Member \{([\s\S]*?)\n\}/)![1]!;
  expect(member).toMatch(/email\s+String\?\s+@unique/);
  expect(member).toMatch(/phone\s+String\s/);
});
