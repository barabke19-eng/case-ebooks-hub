import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    throw new Error(
      "ADMIN_EMAIL and ADMIN_PASSWORD must be set in your environment before seeding."
    );
  }

  if (adminPassword.length < 10) {
    throw new Error("ADMIN_PASSWORD must be at least 10 characters long.");
  }

  const passwordHash = await bcrypt.hash(adminPassword, 12);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      name: "Super Admin",
      email: adminEmail,
      passwordHash,
      role: "ADMIN",
      status: "ACTIVE",
      emailVerified: new Date(),
      // Force the admin to set a fresh password on first login rather than
      // trusting the seeded one long-term.
      mustChangePassword: true,
    },
  });

  console.log(`Admin user ready: ${admin.email} (must change password on first login)`);

  const categories = [
    { name: "Education", type: "BOTH" as const },
    { name: "Business", type: "BOTH" as const },
    { name: "Technology", type: "BOTH" as const },
    { name: "Law", type: "BOTH" as const },
    { name: "Personal Development", type: "BOTH" as const },
    { name: "Religion", type: "BOTH" as const },
    { name: "Health", type: "BOTH" as const },
    { name: "Other", type: "BOTH" as const },
  ];

  for (const cat of categories) {
    const slug = cat.name.toLowerCase().replace(/\s+/g, "-");
    await prisma.category.upsert({
      where: { slug },
      update: {},
      create: { name: cat.name, slug, type: cat.type },
    });
  }

  console.log("Default categories seeded.");

  const lawCategory = await prisma.category.findUnique({ where: { slug: "law" } });
  const bizCategory = await prisma.category.findUnique({ where: { slug: "business" } });

  await prisma.case.upsert({
    where: { slug: "sample-landmark-case" },
    update: {},
    create: {
      title: "Sample Landmark Case",
      slug: "sample-landmark-case",
      description: "A short teaser description of this landmark case, visible to everyone.",
      content:
        "This is the full protected case content. It is only ever sent to the browser of an authenticated user with an ACTIVE subscription, verified on the server for every single request.",
      author: "Admin",
      categoryId: lawCategory?.id,
      published: true,
      isPremium: true,
    },
  });

  await prisma.ebook.upsert({
    where: { slug: "sample-ebook" },
    update: {},
    create: {
      title: "Sample Premium Ebook",
      slug: "sample-ebook",
      description: "A short teaser description of this ebook, visible to everyone.",
      author: "Admin",
      categoryId: bizCategory?.id,
      filePath: "ebooks/sample-ebook.pdf", // object storage key, never public
      published: true,
      isPremium: true,
    },
  });

  console.log("Sample Case and Ebook seeded.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
