import { prisma } from "@/lib/prisma";
import { verifyTransaction } from "@/lib/paystack";
import { activateSubscriptionForPayment, SUBSCRIPTION_PRICE_KOBO } from "@/lib/subscription";

export type ProcessResult =
  | { outcome: "already_processed" }
  | { outcome: "success" }
  | { outcome: "failed"; reason: string }
  | { outcome: "not_found" };

/**
 * The single, shared path for turning a Paystack reference into an activated
 * subscription. Called from BOTH the webhook handler and the client-facing
 * verify endpoint, so no matter which one fires first, the outcome is
 * identical and idempotent — the second caller just sees "already_processed".
 *
 * Idempotency is enforced by checking payment.status inside a DB transaction
 * before doing anything else, so concurrent webhook + poll requests can never
 * both activate a subscription for the same reference.
 */
export async function processVerifiedPayment(reference: string): Promise<ProcessResult> {
  const payment = await prisma.payment.findUnique({ where: { reference } });
  if (!payment) return { outcome: "not_found" };

  // Already handled — never process the same reference twice.
  if (payment.status === "SUCCESSFUL") return { outcome: "already_processed" };
  if (payment.status === "FAILED") return { outcome: "failed", reason: payment.gatewayResponse ?? "Payment failed." };

  // Always re-verify directly against Paystack's servers. Never trust the
  // webhook payload's "status" field alone, and never trust anything the
  // browser claims about payment success.
  const verified = await verifyTransaction(reference);

  if (verified.reference !== reference) {
    return { outcome: "failed", reason: "Reference mismatch." };
  }

  if (verified.status !== "success") {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: "FAILED", gatewayResponse: verified.gateway_response },
    });
    return { outcome: "failed", reason: verified.gateway_response || "Payment was not completed." };
  }

  // Verify amount and currency exactly match what we charged for — this
  // stops a tampered checkout session from paying less than ₦1,000 and
  // still getting activated.
  if (verified.amount !== payment.amount || verified.currency !== payment.currency) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: "FAILED", gatewayResponse: "Amount/currency mismatch." },
    });
    return { outcome: "failed", reason: "Payment amount did not match the expected subscription price." };
  }

  // Wrap the final state transition in a transaction, re-checking status
  // inside it, so two near-simultaneous calls (webhook race + poll race)
  // can't both slip through and double-activate.
  const result = await prisma.$transaction(async (tx) => {
    const fresh = await tx.payment.findUnique({ where: { id: payment.id } });
    if (!fresh || fresh.status === "SUCCESSFUL") return "already_processed" as const;

    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "SUCCESSFUL",
        paidAt: verified.paid_at ? new Date(verified.paid_at) : new Date(),
        gatewayResponse: verified.gateway_response,
        metadata: verified as any,
      },
    });

    return "success" as const;
  });

  if (result === "already_processed") return { outcome: "already_processed" };

  await activateSubscriptionForPayment({
    userId: payment.userId,
    paymentId: payment.id,
    amountKobo: SUBSCRIPTION_PRICE_KOBO,
    currency: payment.currency,
  });

  await prisma.notification.create({
    data: {
      userId: payment.userId,
      type: "PAYMENT_SUCCESSFUL",
      title: "Payment successful",
      message: `Your ₦${(payment.amount / 100).toLocaleString()} payment was verified. Premium access is now active.`,
    },
  });

  return { outcome: "success" };
}
