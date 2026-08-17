import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, withErrorHandling } from "@/lib/apiGuards";

export const GET = withErrorHandling(async () => {
  await requireAdmin();

  const [
    totalUsers,
    activeSubscribers,
    unpaidUsers,
    expiredSubscriptions,
    totalSuccessfulPayments,
    revenueAgg,
    totalCases,
    totalEbooks,
  ] = await Promise.all([
    prisma.user.count({ where: { role: "USER" } }),
    prisma.subscription.count({ where: { status: "ACTIVE" } }),
    prisma.subscription.count({ where: { status: "FREE" } }),
    prisma.subscription.count({ where: { status: "EXPIRED" } }),
    prisma.payment.count({ where: { status: "SUCCESSFUL" } }),
    prisma.payment.aggregate({ where: { status: "SUCCESSFUL" }, _sum: { amount: true } }),
    prisma.case.count(),
    prisma.ebook.count(),
  ]);

  return NextResponse.json({
    totalUsers,
    activeSubscribers,
    unpaidUsers,
    expiredSubscriptions,
    totalSuccessfulPayments,
    totalRevenueNaira: (revenueAgg._sum.amount ?? 0) / 100,
    totalCases,
    totalEbooks,
  });
});
