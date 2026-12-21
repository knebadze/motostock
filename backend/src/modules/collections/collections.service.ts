import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/ApiError.js";
import { runUniqueCheckedWrite } from "../../lib/prismaErrors.js";
import { deleteUploadedImage, saveUploadedImage } from "../../lib/storage.js";
import { endOfDayTbilisi, startOfDayTbilisi, toTbilisiDateOnly } from "../../lib/tbilisi-dates.js";
import type { Prisma } from "../../generated/prisma/index.js";
import { resolveCategoryAndDescendantIds } from "../categories/categories.service.js";
import { getCategoryTree } from "../categories/category-tree-cache.js";
import { collectionsRepository, type CollectionRow } from "./collections.repository.js";
import type { CollectionRulesInput, CreateCollectionInput, UpdateCollectionInput } from "./collections.schema.js";

const NOT_FOUND = "კოლექცია ვერ მოიძებნა";
const SLUG_TAKEN = "ეს slug უკვე გამოყენებულია";

// Live = switched on and today inside its (optional) date window. The one
// definition the storefront page, the product filter's callers and the
// COLLECTION slide (hero-slides.service.ts) all go by.
export function isCollectionLive(
  collection: { isActive: boolean; startDate: Date | null; endDate: Date | null },
  now = new Date(),
): boolean {
  if (!collection.isActive) return false;
  if (collection.startDate && now < collection.startDate) return false;
  if (collection.endDate && now > collection.endDate) return false;
  return true;
}

function toResponse(row: CollectionRow) {
  return {
    id: row.id,
    slug: row.slug,
    name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu },
    description:
      row.descriptionKa != null
        ? { ka: row.descriptionKa, en: row.descriptionEn ?? "", ru: row.descriptionRu ?? "" }
        : null,
    imageUrl: row.imageUrl,
    mobileImageUrl: row.mobileImageUrl,
    youtubeUrl: row.youtubeVideoId ? `https://www.youtube.com/watch?v=${row.youtubeVideoId}` : null,
    startDate: row.startDate ? toTbilisiDateOnly(row.startDate) : null,
    endDate: row.endDate ? toTbilisiDateOnly(row.endDate) : null,
    newSince: row.newSince ? toTbilisiDateOnly(row.newSince) : null,
    onSaleOnly: row.onSaleOnly,
    showInHeader: row.showInHeader,
    headerColor: row.headerColor,
    isActive: row.isActive,
    isLive: isCollectionLive(row),
    categoryIds: row.categories.map((link) => link.categoryId),
    brandIds: row.brands.map((link) => link.productBrandId),
    products: row.products.map((link) => ({ id: link.productId, name: link.product.nameKa })),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// Hybrid membership: (every rule that's set, ANDed) OR hand-picked. With no
// rule set the rules side matches nothing (a manual-only collection), and
// with nothing at all the collection is empty — never "every product".
export async function buildMembershipWhere(rules: {
  categoryIds: number[];
  brandIds: number[];
  newSince: Date | null;
  onSaleOnly?: boolean;
  productIds: number[];
}): Promise<Prisma.ProductWhereInput> {
  const ruleClauses: Prisma.ProductWhereInput[] = [];
  if (rules.categoryIds.length > 0) {
    const tree = await getCategoryTree();
    const expanded = new Set<number>();
    for (const categoryId of rules.categoryIds) {
      for (const id of await resolveCategoryAndDescendantIds(categoryId, tree)) expanded.add(id);
    }
    ruleClauses.push({ categoryId: { in: [...expanded] } });
  }
  if (rules.brandIds.length > 0) ruleClauses.push({ productBrandId: { in: rules.brandIds } });
  if (rules.newSince) ruleClauses.push({ createdAt: { gte: rules.newSince } });
  // Same "on sale now" test as the shop's onSale filter (an active variant
  // with a discount running today).
  if (rules.onSaleOnly) {
    const now = new Date();
    ruleClauses.push({
      variants: { some: { isActive: true, discounts: { some: { startDate: { lte: now }, endDate: { gte: now } } } } },
    });
  }

  const or: Prisma.ProductWhereInput[] = [];
  if (ruleClauses.length > 0) or.push({ AND: ruleClauses });
  if (rules.productIds.length > 0) or.push({ id: { in: rules.productIds } });
  return or.length > 0 ? { OR: or } : { id: { in: [] } };
}

// The product-list filter (products.service.ts, ?collectionId=). An unknown
// id matches nothing rather than erroring — it's a public query param.
export async function buildCollectionProductWhere(collectionId: number): Promise<Prisma.ProductWhereInput> {
  const rules = await collectionsRepository.findRules(collectionId);
  if (!rules) return { id: { in: [] } };
  return buildMembershipWhere({
    categoryIds: rules.categories.map((link) => link.categoryId),
    brandIds: rules.brands.map((link) => link.productBrandId),
    newSince: rules.newSince,
    onSaleOnly: rules.onSaleOnly,
    productIds: rules.products.map((link) => link.productId),
  });
}

// Admin form's live counter — same rules, not yet saved.
export async function previewCollectionProductCount(input: CollectionRulesInput) {
  const where = await buildMembershipWhere({
    categoryIds: input.categoryIds ?? [],
    brandIds: input.brandIds ?? [],
    newSince: input.newSince ? startOfDayTbilisi(input.newSince) : null,
    onSaleOnly: input.onSaleOnly ?? false,
    productIds: input.productIds ?? [],
  });
  return { count: await collectionsRepository.countProducts(where) };
}

async function assertIdsExist(model: "category" | "productBrand" | "product", ids: number[] | undefined, message: string) {
  if (!ids || ids.length === 0) return;
  const unique = [...new Set(ids)];
  const found = await collectionsRepository.existingIds(model, unique);
  if (found.size !== unique.length) throw new ApiError(400, message);
}

async function assertMembershipValid(input: CollectionRulesInput) {
  await assertIdsExist("category", input.categoryIds, "მითითებული კატეგორია არ არსებობს");
  await assertIdsExist("productBrand", input.brandIds, "მითითებული ბრენდი არ არსებობს");
  await assertIdsExist("product", input.productIds, "მითითებული პროდუქტი არ არსებობს");
}

function assertDateOrder(startDate: string | null | undefined, endDate: string | null | undefined) {
  if (startDate && endDate && startDate > endDate) {
    throw new ApiError(400, "დასრულების თარიღი დაწყების თარიღზე ადრე ვერ იქნება");
  }
}

// "sitemap" / "cards" / "header" would be shadowed by GET /collections/public/sitemap|cards|header.
function assertSlugAllowed(slug: string | undefined) {
  if (slug === "sitemap" || slug === "cards" || slug === "header") throw new ApiError(409, "ეს slug დაცულია სისტემისთვის, აირჩიეთ სხვა");
}

// The 11-character video id from a pasted YouTube link (watch?v=, youtu.be/,
// /shorts/, /embed/, /live/) or a bare id; "" / null = no video. Anything
// else is rejected, so the page only ever embeds a real YouTube id.
export function parseYoutubeVideoId(url: string | null | undefined): string | null {
  const value = url?.trim();
  if (!value) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;
  let parsed: URL;
  try {
    parsed = new URL(value.startsWith("http") ? value : `https://${value}`);
  } catch {
    throw new ApiError(400, "YouTube-ის ბმული არასწორია");
  }
  const host = parsed.hostname.replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") id = parsed.pathname.slice(1).split("/")[0] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id =
      parsed.searchParams.get("v") ??
      parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/)?.[1] ??
      null;
  }
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) throw new ApiError(400, "YouTube-ის ბმული არასწორია");
  return id;
}

// The homepage NEEDS section's cards: the given collections that are live
// right now, in the given order (unknown / not-live ids just drop out).
export async function listCollectionCards(ids: number[]) {
  const rows = await prisma.collection.findMany({
    where: { id: { in: ids }, isActive: true },
    select: { id: true, slug: true, nameKa: true, nameEn: true, nameRu: true, imageUrl: true, mobileImageUrl: true, isActive: true, startDate: true, endDate: true },
  });
  const byId = new Map(rows.filter((row) => isCollectionLive(row)).map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    return [
      {
        id: row.id,
        slug: row.slug,
        name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu },
        imageUrl: row.imageUrl,
        mobileImageUrl: row.mobileImageUrl,
      },
    ];
  });
}

const dedupe = (ids: number[] | undefined) => (ids === undefined ? undefined : [...new Set(ids)]);

export async function listCollections() {
  const rows = await collectionsRepository.findMany();
  return rows.map(toResponse);
}

export async function getCollection(id: number) {
  const row = await collectionsRepository.findById(id);
  if (!row) throw new ApiError(404, NOT_FOUND);
  return toResponse(row);
}

// Storefront page. 404 = no such collection; isLive false = it exists but
// isn't showing (switched off, not started, or expired and not yet pruned)
// — the page redirects to /shop then, so old links keep working.
export async function getPublicCollection(slug: string) {
  const row = await collectionsRepository.findBySlug(slug);
  if (!row) throw new ApiError(404, NOT_FOUND);
  if (!isCollectionLive(row)) return { item: null, isLive: false };
  return {
    isLive: true,
    item: {
      id: row.id,
      slug: row.slug,
      name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu },
      description:
        row.descriptionKa != null
          ? { ka: row.descriptionKa, en: row.descriptionEn ?? "", ru: row.descriptionRu ?? "" }
          : null,
      imageUrl: row.imageUrl,
      mobileImageUrl: row.mobileImageUrl,
      youtubeVideoId: row.youtubeVideoId,
      endDate: row.endDate ? toTbilisiDateOnly(row.endDate) : null,
    },
  };
}

// The storefront header's highlighted link ("შავი პარასკევი"): the
// collection marked showInHeader, only while it's live; else null.
export async function getHeaderLink() {
  const row = await collectionsRepository.findHeaderCollection();
  if (!row || !isCollectionLive(row)) return null;
  return {
    slug: row.slug,
    name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu },
    color: row.headerColor,
  };
}

// Live collections' URLs — the storefront sitemap's feed.
export async function listLiveCollectionSitemapEntries() {
  const rows = await prisma.collection.findMany({
    where: { isActive: true },
    select: { slug: true, isActive: true, startDate: true, endDate: true, updatedAt: true },
  });
  return rows.filter((row) => isCollectionLive(row)).map((row) => ({ slug: row.slug, updatedAt: row.updatedAt }));
}

export async function createCollection(input: CreateCollectionInput) {
  assertSlugAllowed(input.slug);
  assertDateOrder(input.startDate, input.endDate);
  await assertMembershipValid(input);
  if (await collectionsRepository.findBySlug(input.slug)) throw new ApiError(409, SLUG_TAKEN);

  const row = await runUniqueCheckedWrite(
    () =>
      collectionsRepository.create({
        slug: input.slug,
        nameKa: input.name.ka,
        nameEn: input.name.en,
        nameRu: input.name.ru,
        descriptionKa: input.description?.ka ?? null,
        descriptionEn: input.description?.en ?? null,
        descriptionRu: input.description?.ru ?? null,
        startDate: input.startDate ? startOfDayTbilisi(input.startDate) : null,
        endDate: input.endDate ? endOfDayTbilisi(input.endDate) : null,
        newSince: input.newSince ? startOfDayTbilisi(input.newSince) : null,
        youtubeVideoId: parseYoutubeVideoId(input.youtubeUrl),
        isActive: input.isActive ?? true,
        onSaleOnly: input.onSaleOnly ?? false,
        showInHeader: input.showInHeader ?? false,
        headerColor: input.headerColor ?? null,
        categoryIds: dedupe(input.categoryIds) ?? [],
        brandIds: dedupe(input.brandIds) ?? [],
        productIds: dedupe(input.productIds) ?? [],
      }),
    "slug",
    SLUG_TAKEN,
  );
  return toResponse(row);
}

export async function updateCollection(id: number, input: UpdateCollectionInput) {
  const existing = await collectionsRepository.findById(id);
  if (!existing) throw new ApiError(404, NOT_FOUND);

  const startDate =
    input.startDate !== undefined ? input.startDate : existing.startDate && toTbilisiDateOnly(existing.startDate);
  const endDate = input.endDate !== undefined ? input.endDate : existing.endDate && toTbilisiDateOnly(existing.endDate);
  assertSlugAllowed(input.slug);
  assertDateOrder(startDate, endDate);
  await assertMembershipValid(input);
  if (input.slug && input.slug !== existing.slug && (await collectionsRepository.findBySlug(input.slug))) {
    throw new ApiError(409, SLUG_TAKEN);
  }

  const row = await runUniqueCheckedWrite(
    () =>
      collectionsRepository.update(id, {
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.name !== undefined ? { nameKa: input.name.ka, nameEn: input.name.en, nameRu: input.name.ru } : {}),
        ...(input.description !== undefined
          ? {
              descriptionKa: input.description?.ka ?? null,
              descriptionEn: input.description?.en ?? null,
              descriptionRu: input.description?.ru ?? null,
            }
          : {}),
        ...(input.startDate !== undefined
          ? { startDate: input.startDate ? startOfDayTbilisi(input.startDate) : null }
          : {}),
        ...(input.endDate !== undefined ? { endDate: input.endDate ? endOfDayTbilisi(input.endDate) : null } : {}),
        ...(input.newSince !== undefined
          ? { newSince: input.newSince ? startOfDayTbilisi(input.newSince) : null }
          : {}),
        ...(input.youtubeUrl !== undefined ? { youtubeVideoId: parseYoutubeVideoId(input.youtubeUrl) } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.onSaleOnly !== undefined ? { onSaleOnly: input.onSaleOnly } : {}),
        ...(input.showInHeader !== undefined ? { showInHeader: input.showInHeader } : {}),
        ...(input.headerColor !== undefined ? { headerColor: input.headerColor } : {}),
        categoryIds: dedupe(input.categoryIds),
        brandIds: dedupe(input.brandIds),
        productIds: dedupe(input.productIds),
      }),
    "slug",
    SLUG_TAKEN,
  );
  return toResponse(row);
}

export async function setCollectionImage(id: number, kind: "desktop" | "mobile", file: Express.Multer.File) {
  const existing = await collectionsRepository.findById(id);
  if (!existing) throw new ApiError(404, NOT_FOUND);

  const url = await saveUploadedImage("collections", file);
  const row = await collectionsRepository.updateImages(
    id,
    kind === "desktop" ? { imageUrl: url } : { mobileImageUrl: url },
  );
  void deleteUploadedImage(kind === "desktop" ? existing.imageUrl : existing.mobileImageUrl);
  return toResponse(row);
}

export async function removeCollectionMobileImage(id: number) {
  const existing = await collectionsRepository.findById(id);
  if (!existing) throw new ApiError(404, NOT_FOUND);

  const row = await collectionsRepository.updateImages(id, { mobileImageUrl: null });
  void deleteUploadedImage(existing.mobileImageUrl);
  return toResponse(row);
}

// Deletes a collection together with its COLLECTION slides (which would
// otherwise linger, pointing nowhere) and every image file involved. Shared
// by the admin delete and the expired-collections prune job.
export async function deleteCollectionWithSlides(id: number) {
  const collection = await prisma.collection.findUnique({
    where: { id },
    select: { imageUrl: true, mobileImageUrl: true, heroSlides: { select: { imageUrl: true, mobileImageUrl: true } } },
  });
  if (!collection) return false;

  await prisma.$transaction([
    prisma.heroSlide.deleteMany({ where: { collectionId: id } }),
    prisma.collection.delete({ where: { id } }),
  ]);
  for (const url of [
    collection.imageUrl,
    collection.mobileImageUrl,
    ...collection.heroSlides.flatMap((slide) => [slide.imageUrl, slide.mobileImageUrl]),
  ]) {
    void deleteUploadedImage(url);
  }
  return true;
}

export async function deleteCollection(id: number) {
  if (!(await deleteCollectionWithSlides(id))) throw new ApiError(404, NOT_FOUND);
}
