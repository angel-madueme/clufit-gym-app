import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { createMailTransport, sendEmail } from "@/server/email/mailer";
import { buildTestEmail } from "@/server/email/templates/test-email";
import { EnvConfigError } from "@/server/env";

async function main(): Promise<void> {
  const recipient = process.argv[2]?.trim() ?? "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    process.stderr.write("Usage: npm run email:test -- <recipient-email>\n");
    process.exitCode = 1;
    return;
  }

  if (existsSync(".env")) {
    loadEnvFile(".env");
  }

  const transport = createMailTransport();
  await transport.verify();

  const payload = buildTestEmail();
  const result = await sendEmail(
    {
      to: recipient,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    },
    transport,
  );

  process.stdout.write(`OK ${result.messageId}\n`);
}

main().catch((error: unknown) => {
  if (error instanceof EnvConfigError) {
    process.stderr.write(`Error: ${error.message}\n`);
  } else if (
    error instanceof Error &&
    error.message.startsWith("Email delivery failed")
  ) {
    process.stderr.write(`Error: ${error.message}\n`);
  } else if (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string" &&
    /^[A-Z0-9_]{2,32}$/.test((error as { code: string }).code)
  ) {
    process.stderr.write(
      `Error: SMTP check or send failed (${(error as { code: string }).code}).\n`,
    );
  } else {
    process.stderr.write("Error: SMTP check or send failed.\n");
  }
  process.exit(1);
});
