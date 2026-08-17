/**
 * Standalone script to expire subscriptions, for deployments that use a
 * traditional cron job / task scheduler instead of Vercel Cron.
 *
 * Usage: npm run expire-subscriptions
 * Suggested schedule: every hour, e.g. via crontab:
 *   0 * * * * cd /path/to/app && npm run expire-subscriptions >> /var/log/ceh-cron.log 2>&1
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const now = new Date();

  const expired = await prisma.subscription.updateMany({
    where: { status: "ACTIVE", expiresAt: { lt: now } },
    data: { status: "EXPIRED" },
  });

  console.log(`[${now.toISOString()}] Expired ${expired.count} subscription(s).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
