// { quiet: true }: no dotenv promotional "tip" line in the output (see
// src/config/env.ts) — `import "dotenv/config"` can't pass options.
import { config as loadEnv } from "dotenv";
loadEnv({ quiet: true });
import { prisma } from "../src/config/prisma.js";
import { applyBulkDiscounts } from "../src/modules/bulk-discounts/bulk-discounts.service.js";

// Demo homepage "სპეციალური შეთავაზებები" — TEST SERVER ONLY, like the other
// demo seeds. Two offers for the next 30 days:
//   1. Alpinestars -20%: a real bulk discount (event) on every active
//      Alpinestars variant, the banner linking to that event's products;
//   2. free battery installation: a service promo linking to the batteries
//      category.
// Run: `npx tsx prisma/seed-special-offers.ts`. Safe to re-run: an offer
// whose Georgian title already exists is skipped (and so is its discount).
// Texts stay within the admin form's limits (title 60, highlight 40).
// Images aren't seeded — upload them in the admin (სპეციალური შეთავაზებები).

const DAYS = 30;

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

async function offerExists(titleKa: string) {
  return (await prisma.specialOffer.count({ where: { titleKa } })) > 0;
}

async function main() {
  const start = new Date();
  const end = new Date(start.getTime() + DAYS * 86_400_000);

  // 1. Alpinestars -20%
  const alpinestarsTitle = "Alpinestars-ის ეკიპირება";
  if (await offerExists(alpinestarsTitle)) {
    console.log("exists: Alpinestars");
  } else {
    const brand = await prisma.productBrand.findFirst({
      where: { name: { equals: "Alpinestars", mode: "insensitive" } },
      select: { id: true },
    });
    const variants = brand
      ? await prisma.productVariant.findMany({
          where: { isActive: true, product: { productBrandId: brand.id } },
          select: { id: true },
        })
      : [];
    if (variants.length === 0) {
      console.log("skipped Alpinestars: no active Alpinestars products");
    } else {
      const { eventId } = await applyBulkDiscounts({
        targetType: "PRODUCT",
        itemIds: variants.map((variant) => variant.id),
        discountPercent: 20,
        startDate: isoDate(start),
        endDate: isoDate(end),
        event: { nameKa: "Alpinestars -20%", nameEn: "Alpinestars -20%", nameRu: "Alpinestars -20%" },
      });
      await prisma.specialOffer.create({
        data: {
          titleKa: alpinestarsTitle,
          titleEn: "Alpinestars riding gear",
          titleRu: "Экипировка Alpinestars",
          highlightKa: "-20%",
          highlightEn: "-20%",
          highlightRu: "-20%",
          buttonLabelKa: "ნახვა",
          buttonLabelEn: "Shop now",
          buttonLabelRu: "Смотреть",
          backgroundColor: "#b3121b",
          titleColor: "#ffffff",
          highlightColor: "#ffdc00",
          buttonColor: "#ffffff",
          linkType: "BULK_EVENT",
          bulkDiscountEventId: eventId,
          startDate: start,
          endDate: end,
          sortOrder: 0,
        },
      });
      console.log(`created: Alpinestars -20% (${variants.length} variants, event ${eventId})`);
    }
  }

  // 2. Free battery installation
  const batteryTitle = "იყიდე აკუმულატორი";
  if (await offerExists(batteryTitle)) {
    console.log("exists: battery installation");
  } else {
    const batteries = await prisma.category.findUnique({ where: { slug: "batteries" }, select: { id: true } });
    await prisma.specialOffer.create({
      data: {
        titleKa: batteryTitle,
        titleEn: "Buy a battery",
        titleRu: "Купи аккумулятор",
        highlightKa: "უფასო მონტაჟი",
        highlightEn: "Free installation",
        highlightRu: "Бесплатная установка",
        buttonLabelKa: "აკუმულატორები",
        buttonLabelEn: "Batteries",
        buttonLabelRu: "Аккумуляторы",
        backgroundColor: "#14213d",
        titleColor: "#ffffff",
        highlightColor: "#ffdc00",
        buttonColor: "#ffffff",
        linkType: "CUSTOM",
        customLink: batteries ? `/shop?categoryId=${batteries.id}` : "/shop",
        startDate: start,
        endDate: end,
        sortOrder: 1,
      },
    });
    console.log("created: battery installation");
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
