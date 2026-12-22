// { quiet: true }: no dotenv promotional "tip" line in the output (see
// src/config/env.ts) — `import "dotenv/config"` can't pass options.
import { config as loadEnv } from "dotenv";
loadEnv({ quiet: true });
import { prisma } from "../src/config/prisma.js";

// Demo "რისი გამოწერა შეიძლება" list for the /special-order page — TEST
// SERVER ONLY, like the other demo seeds. Run:
// `npx tsx prisma/seed-special-order-items.ts`. Safe to re-run: an item whose
// Georgian name already exists is skipped. Photos aren't seeded (deleting an
// item deletes its image file, so product photos can't be shared) — upload
// them in the admin (გამოწერის პროდუქცია).

const ITEMS = [
  {
    name: { ka: "სათადარიგო ნაწილები", en: "Spare parts", ru: "Запчасти" },
    description: {
      ka: "ორიგინალი და ანალოგი, ნებისმიერი მწარმოებლის",
      en: "Original and aftermarket, any manufacturer",
      ru: "Оригинал и аналоги, любой производитель",
    },
  },
  {
    name: { ka: "ჩაფხუტები", en: "Helmets", ru: "Шлемы" },
    description: {
      ka: "სასურველი მოდელი, ზომა და ფერი",
      en: "The model, size and colour you want",
      ru: "Нужная модель, размер и цвет",
    },
  },
  {
    name: { ka: "ეკიპირება", en: "Riding gear", ru: "Экипировка" },
    description: {
      ka: "ქურთუკები, ხელთათმანები, ფეხსაცმელი, დამცავები",
      en: "Jackets, gloves, boots, protectors",
      ru: "Куртки, перчатки, обувь, защита",
    },
  },
  {
    name: { ka: "საბურავები", en: "Tyres", ru: "Шины" },
    description: {
      ka: "მოტოციკლის, კვადროციკლის და სკუტერის",
      en: "For motorcycles, ATVs and scooters",
      ru: "Для мотоциклов, квадроциклов и скутеров",
    },
  },
  {
    name: { ka: "ზეთები და ქიმია", en: "Oils and care", ru: "Масла и химия" },
    description: {
      ka: "ძრავის ზეთი, ფილტრები, მოვლის საშუალებები",
      en: "Engine oil, filters, care products",
      ru: "Моторное масло, фильтры, средства ухода",
    },
  },
  {
    name: { ka: "ტიუნინგი და აქსესუარები", en: "Tuning and accessories", ru: "Тюнинг и аксессуары" },
    description: {
      ka: "გამონაბოლქვი, განათება, ჩანთები, დაცვა",
      en: "Exhausts, lighting, luggage, protection",
      ru: "Выхлоп, свет, кофры, защита",
    },
  },
];

async function main() {
  const { _max } = await prisma.specialOrderItem.aggregate({ _max: { sortOrder: true } });
  let sortOrder = (_max.sortOrder ?? -1) + 1;
  for (const item of ITEMS) {
    const exists = await prisma.specialOrderItem.count({ where: { nameKa: item.name.ka } });
    if (exists > 0) {
      console.log(`exists: ${item.name.ka}`);
      continue;
    }
    await prisma.specialOrderItem.create({
      data: {
        nameKa: item.name.ka,
        nameEn: item.name.en,
        nameRu: item.name.ru,
        descriptionKa: item.description.ka,
        descriptionEn: item.description.en,
        descriptionRu: item.description.ru,
        sortOrder: sortOrder++,
      },
    });
    console.log(`created: ${item.name.ka}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
