// { quiet: true }: no dotenv promotional "tip" line in the output (see
// src/config/env.ts) — `import "dotenv/config"` can't pass options.
import { config as loadEnv } from "dotenv";
loadEnv({ quiet: true });
import { prisma } from "../src/config/prisma.js";
import { listHomepageSections } from "../src/modules/homepage-sections/homepage-sections.service.js";

// Demo "შეარჩიე საჭიროების მიხედვით" content — TEST SERVER ONLY, like the
// other demo seeds. Three collections ("needs") built from category rules,
// each with a sample YouTube video, put into the homepage NEEDS section.
// Run: `npx tsx prisma/seed-needs.ts`. Safe to re-run: collections are
// matched by slug and left alone if they exist; the section only gains the
// ones it doesn't list yet. Photos aren't seeded — upload them in the admin
// (კოლექციები). Real needs pages are made by the admin, not by this file.

// "Me at the zoo" (YouTube's first video) — a stable, harmless public id,
// only so the video button has something to open. Replace in the admin.
const SAMPLE_VIDEO_ID = "jNQXAC9IVRw";

const NEEDS = [
  {
    slug: "my-first-moto",
    name: { ka: "ჩემი პირველი მოტო", en: "My first motorcycle", ru: "Мой первый мотоцикл" },
    description: {
      ka: "შეარჩიე შენი პირველი მოტოეკიპირება — ყველაფერი, რაც უსაფრთხო და კომფორტული დასაწყისისთვის გჭირდება.",
      en: "Pick your first riding gear — everything you need for a safe and comfortable start.",
      ru: "Подбери свою первую мотоэкипировку — всё для безопасного и комфортного старта.",
    },
    categorySlugs: ["helmets", "jackets", "gloves", "boots", "protection"],
  },
  {
    slug: "city-riding",
    name: { ka: "ქალაქში", en: "City riding", ru: "По городу" },
    description: {
      ka: "ყოველდღიური გადაადგილებისთვის — მსუბუქი ეკიპირება, დაცვა წვიმისგან და უსაფრთხოება პარკირებისას.",
      en: "For everyday riding — light gear, rain protection and security when you park.",
      ru: "Для ежедневных поездок — лёгкая экипировка, защита от дождя и безопасность на парковке.",
    },
    categorySlugs: ["helmets", "jackets", "gloves", "rain-gear", "security"],
  },
  {
    slug: "touring",
    name: { ka: "მოგზაურობისთვის", en: "For touring", ru: "Для путешествий" },
    description: {
      ka: "გრძელი მარშრუტებისთვის — საბარგული, ინტერკომი, კომბინიზონი და ყველაფერი, რაც გზაში გამოგადგება.",
      en: "For long routes — luggage, intercoms, riding suits and everything useful on the road.",
      ru: "Для дальних маршрутов — багаж, интеркомы, комбинезоны и всё, что пригодится в пути.",
    },
    categorySlugs: ["luggage", "intercoms", "riding-suits", "rain-gear", "boots"],
  },
];

async function main() {
  const createdIds: number[] = [];
  for (const need of NEEDS) {
    const existing = await prisma.collection.findUnique({ where: { slug: need.slug }, select: { id: true } });
    if (existing) {
      console.log(`exists: ${need.slug}`);
      createdIds.push(existing.id);
      continue;
    }
    const categories = await prisma.category.findMany({
      where: { slug: { in: need.categorySlugs } },
      select: { id: true },
    });
    const collection = await prisma.collection.create({
      data: {
        slug: need.slug,
        nameKa: need.name.ka,
        nameEn: need.name.en,
        nameRu: need.name.ru,
        descriptionKa: need.description.ka,
        descriptionEn: need.description.en,
        descriptionRu: need.description.ru,
        youtubeVideoId: SAMPLE_VIDEO_ID,
        isActive: true,
        categories: { create: categories.map((category) => ({ categoryId: category.id })) },
      },
      select: { id: true },
    });
    console.log(`created: ${need.slug} (${categories.length} categories)`);
    createdIds.push(collection.id);
  }

  // Make sure the NEEDS section row exists (bootstrapped lazily), then add
  // the demo collections it doesn't list yet, keeping the admin's own order.
  await listHomepageSections();
  const section = await prisma.homepageSection.findUnique({ where: { type: "NEEDS" } });
  if (section) {
    const missing = createdIds.filter((id) => !section.collectionIds.includes(id));
    if (missing.length > 0) {
      await prisma.homepageSection.update({
        where: { id: section.id },
        data: { collectionIds: [...section.collectionIds, ...missing], isActive: true },
      });
    }
    console.log(`NEEDS section: ${section.collectionIds.length + missing.length} collections`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
