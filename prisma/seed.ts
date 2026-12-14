import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Tier } from "../src/generated/prisma/client";

function assertNotProduction(): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to run prisma/seed.ts when NODE_ENV is production.");
  }
}

assertNotProduction();

if (existsSync(".env")) {
  loadEnvFile(".env");
}

assertNotProduction();

function utcDateFromToday(offsetDays: number): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays),
  );
}

interface SeedMemberInput {
  memberNumber: string;
  firstName: string;
  lastName: string;
  phone: string;
  tier: Tier;
  expiryOffsetDays: number;
  cancelledOffsetDays?: number;
}

const SEED_GYM_ID = "seed-gym-clufit";

const SEED_MEMBERS: readonly SeedMemberInput[] = [
  {
    memberNumber: "100001",
    firstName: "Test",
    lastName: "Member One",
    phone: "+2348000000001",
    tier: Tier.BASIC,
    expiryOffsetDays: 30,
  },
  {
    memberNumber: "100002",
    firstName: "Test",
    lastName: "Member Two",
    phone: "+2348000000002",
    tier: Tier.PREMIUM,
    expiryOffsetDays: 60,
  },
  {
    memberNumber: "100003",
    firstName: "Test",
    lastName: "Member Three",
    phone: "+2348000000003",
    tier: Tier.BASIC,
    expiryOffsetDays: 14,
  },
  {
    memberNumber: "100004",
    firstName: "Test",
    lastName: "Member Four",
    phone: "+2348000000004",
    tier: Tier.PREMIUM,
    expiryOffsetDays: 45,
  },
  {
    memberNumber: "100005",
    firstName: "Test",
    lastName: "Member Five",
    phone: "+2348000000005",
    tier: Tier.BASIC,
    expiryOffsetDays: 7,
  },
  {
    memberNumber: "100006",
    firstName: "Test",
    lastName: "Member Six",
    phone: "+2348000000006",
    tier: Tier.PREMIUM,
    expiryOffsetDays: 90,
  },
  {
    memberNumber: "100007",
    firstName: "Test",
    lastName: "Member Seven",
    phone: "+2348000000007",
    tier: Tier.BASIC,
    expiryOffsetDays: -2,
  },
  {
    memberNumber: "100008",
    firstName: "Test",
    lastName: "Member Eight",
    phone: "+2348000000008",
    tier: Tier.PREMIUM,
    expiryOffsetDays: -15,
  },
  {
    memberNumber: "100009",
    firstName: "Test",
    lastName: "Member Nine",
    phone: "+2348000000009",
    tier: Tier.BASIC,
    expiryOffsetDays: 21,
  },
  {
    memberNumber: "100010",
    firstName: "Test",
    lastName: "Member Ten",
    phone: "+2348000000010",
    tier: Tier.PREMIUM,
    expiryOffsetDays: 10,
    cancelledOffsetDays: -1,
  },
];

async function main(): Promise<void> {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Missing DIRECT_URL or DATABASE_URL environment variable.");
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    const gym = await prisma.gym.upsert({
      where: { id: SEED_GYM_ID },
      update: {
        name: "Clufit Test Gym",
        timezone: "Africa/Lagos",
        graceDays: 3,
      },
      create: {
        id: SEED_GYM_ID,
        name: "Clufit Test Gym",
        timezone: "Africa/Lagos",
        graceDays: 3,
      },
    });

    for (const entry of SEED_MEMBERS) {
      const expiryDate = utcDateFromToday(entry.expiryOffsetDays);
      const cancelledAt =
        entry.cancelledOffsetDays === undefined
          ? null
          : utcDateFromToday(entry.cancelledOffsetDays);

      await prisma.member.upsert({
        where: {
          gymId_memberNumber: {
            gymId: gym.id,
            memberNumber: entry.memberNumber,
          },
        },
        update: {
          firstName: entry.firstName,
          lastName: entry.lastName,
          phone: entry.phone,
          tier: entry.tier,
          expiryDate,
          cancelledAt,
        },
        create: {
          gymId: gym.id,
          memberNumber: entry.memberNumber,
          firstName: entry.firstName,
          lastName: entry.lastName,
          phone: entry.phone,
          tier: entry.tier,
          expiryDate,
          cancelledAt,
        },
      });
    }

    console.log(
      `Seeded ${gym.name} (${gym.id}) and ${SEED_MEMBERS.length} test members.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Seed failed.");
  process.exit(1);
});
