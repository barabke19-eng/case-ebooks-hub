import { prisma } from "@/lib/prisma";
import { SubscriptionStatus } from "@prisma/client";

export const SUBSCRIPTION_PRICE_NAIRA = Number(process.env.SUBSCRIPTION_PRICE_NGN ?? "1000");
export const SUBSCRIPTION_PRICE_KOBO = SUBSCRIPTION_PRICE_NAIRA * 100;
export const SUBSCRIPTION_DURATION_DAYS = Number(process.env.SUBSCRIPTION_DURATION_DAYS ?? "30");

/**
 * The ONLY function that should ever be used to decide whether a user has
 * premium access. Never trust a client-supplied flag. Always re-derive from
 * the database, and lazily flip ACTIVE -> EXPIRED if the expiry date has passed.
 *
 * This is intentionally called on every protected request rather than relying
 * solely on the background cron job, so access is correct even if the cron
 * has not run yet.
 */
export async function getUserAccessStatus(userId: string): Promise<{
  isActive: boolean;
  subscription: Awaited<ReturnType<typeof prisma.subscription.findFirst>>;
}> {
  const subscription = await prisma.subscription.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });

  if (!subscription) {
    return { isActive: false, subscription: null };
  }

  if (subscription.status === "ACTIVE") {
    const now = new Date();
    if (subscription.expiresAt && subscription.expiresAt < now) {
      // Lazily expire it right now, server-side.
      const updated = await prisma.subscription.update({
        where: { id: subscription.id },
        data: { status: "EXPIRED" },
      });

      await prisma.notification.create({
        data: {
          userId,
          type: "SUBSCRIPTION_EXPIRED",
          title: "Your subscription has expired",
          message: "Renew for ₦1,000 to keep enjoying premium Cases and Ebooks.",
        },
      });

      return { isActive: false, subscription: updated };
    }
    return { isActive: true, subscription };
  }

  return { isActive: false, subscription };
}

export async function isUserPremium(userId: string): Promise<boolean> {
  const { isActive } = await getUserAccessStatus(userId);
  return isActive;
}

/**
 * Activates (or extends) a user's subscription. Called ONLY from the verified
 * payment path (webhook or server-side verify endpoint) — never from a
 * client-triggered "mark as paid" action.
 */
export async function activateSubscriptionForPayment(params: {
  userId: string;
  paymentId: string;
  amountKobo: number;
  currency: string;
}) {
  const { userId, paymentId, amountKobo, currency } = params;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.subscription.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });

    const now = new Date();
    // If the user already has time remaining, extend from the current expiry
    // rather than resetting from "now" — this rewards early renewal instead
    // of punishing it.
    const base =
      existing?.status === "ACTIVE" && existing.expiresAt && existing.expiresAt > now
        ? existing.expiresAt
        : now;

    const expiresAt = new Date(base);
    expiresAt.setDate(expiresAt.getDate() + SUBSCRIPTION_DURATION_DAYS);

    let subscription;
    if (existing) {
      subscription = await tx.subscription.update({
        where: { id: existing.id },
        data: {
          status: "ACTIVE" as SubscriptionStatus,
          amount: amountKobo,
          currency,
          startedAt: existing.startedAt ?? now,
          expiresAt,
        },
      });
    } else {
      subscription = await tx.subscription.create({
        data: {
          userId,
          status: "ACTIVE",
          amount: amountKobo,
          currency,
          startedAt: now,
          expiresAt,
        },
      });
    }

    await tx.payment.update({
      where: { id: paymentId },
      data: { subscriptionId: subscription.id },
    });

    await tx.notification.create({
      data: {
        userId,
        type: "SUBSCRIPTION_ACTIVATED",
        title: "Premium access activated!",
        message: `Your subscription is active until ${expiresAt.toDateString()}.`,
      },
    });

    return subscription;
  });
}
