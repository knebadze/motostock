import { ApiError } from "../../lib/ApiError.js";
import { isForeignKeyViolation, runUniqueCheckedWrite } from "../../lib/prismaErrors.js";
import { resolvePage } from "../../lib/pagination.js";
import { applyModelAdminFilters } from "../filters/model/model-filter-registry.js";
import { brandsRepository } from "../brands/brands.repository.js";
import { categoriesRepository } from "../categories/categories.repository.js";
import { invalidateCategoryItemCounts } from "../categories/categories.service.js";
import { modelsRepository } from "./models.repository.js";
import type { CreateModelInput, ModelListQuery, UpdateModelInput } from "./models.schema.js";
import { invalidateVehicleCatalogOptions } from "../vehicle-catalog/vehicle-catalog-options-cache.js";
import { deleteUnlessPromoScoped } from "../../lib/promo-scope-guard.js";
import { Prisma } from "../../generated/prisma/index.js";

type BrandRefRow = { id: number; name: string; slug: string };
type CategoryRefRow = { id: number; nameKa: string; nameEn: string; nameRu: string; slug: string };

type ModelRow = {
  id: number;
  brandId: number;
  categoryId: number;
  name: string;
  slug: string;
  createdAt: Date;
  updatedAt: Date;
  brand: BrandRefRow;
  category: CategoryRefRow;
};

function toCategoryRef(row: CategoryRefRow) {
  return { id: row.id, name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu }, slug: row.slug };
}

function toResponse(model: ModelRow) {
  return {
    id: model.id,
    brandId: model.brandId,
    brand: model.brand,
    categoryId: model.categoryId,
    category: toCategoryRef(model.category),
    name: model.name,
    slug: model.slug,
    createdAt: model.createdAt,
    updatedAt: model.updatedAt,
  };
}

async function assertBrandExists(brandId: number) {
  const brand = await brandsRepository.findById(brandId);
  if (!brand) {
    throw new ApiError(400, "მითითებული მარკა არ არსებობს");
  }
}

async function assertCategoryExists(categoryId: number) {
  const category = await categoriesRepository.findById(categoryId);
  if (!category) {
    throw new ApiError(400, "მითითებული ტიპი (კატეგორია) არ არსებობს");
  }
}

const DEFAULT_PAGE_SIZE = 20;

// page/pageSize only trigger real pagination when the caller sends at least
// one of them (see modelListQuerySchema) — every other caller (brand/model
// pickers, PromoCodeFormModal's brandId-only lookup) keeps getting the full,
// unbounded list under the old `{ models: [...] }` shape.
export async function listModels(query: ModelListQuery = {}) {
  const adminWhere = applyModelAdminFilters(query.adminFilters);
  const where: Prisma.ModelWhereInput | undefined =
    query.brandId != null
      ? { AND: [{ brandId: query.brandId }, ...(adminWhere ? [adminWhere] : [])] }
      : adminWhere;

  if (query.page == null && query.pageSize == null) {
    const models = await modelsRepository.findMany(where);
    const items = models.map(toResponse);
    return { items, total: items.length, page: 1, pageSize: items.length || DEFAULT_PAGE_SIZE };
  }

  const { page, pageSize, skip, take } = resolvePage(query, DEFAULT_PAGE_SIZE);
  const [rows, total] = await Promise.all([
    modelsRepository.findMany(where, skip, take),
    modelsRepository.count(where),
  ]);
  return { items: rows.map(toResponse), total, page, pageSize };
}

export async function getModel(id: number) {
  const model = await modelsRepository.findById(id);
  if (!model) {
    throw new ApiError(404, "მოდელი ვერ მოიძებნა");
  }
  return toResponse(model);
}

export async function createModel(input: CreateModelInput) {
  await assertBrandExists(input.brandId);
  await assertCategoryExists(input.categoryId);

  const existing = await modelsRepository.findByBrandAndSlug(input.brandId, input.slug);
  if (existing) {
    throw new ApiError(409, "ამ მარკაზე ეს slug უკვე გამოყენებულია");
  }

  const model = await runUniqueCheckedWrite(
    () =>
      modelsRepository.create({
        brandId: input.brandId,
        categoryId: input.categoryId,
        name: input.name,
        slug: input.slug,
      }),
    "slug",
    "ამ მარკაზე ეს slug უკვე გამოყენებულია",
  );
  invalidateVehicleCatalogOptions();
  return toResponse(model);
}

export async function updateModel(id: number, input: UpdateModelInput) {
  const existing = await modelsRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "მოდელი ვერ მოიძებნა");
  }

  if (input.brandId !== undefined) {
    await assertBrandExists(input.brandId);
  }
  if (input.categoryId !== undefined) {
    await assertCategoryExists(input.categoryId);
  }

  const targetBrandId = input.brandId ?? existing.brandId;
  if (input.slug && (input.slug !== existing.slug || targetBrandId !== existing.brandId)) {
    const bySlug = await modelsRepository.findByBrandAndSlug(targetBrandId, input.slug);
    if (bySlug) {
      throw new ApiError(409, "ამ მარკაზე ეს slug უკვე გამოყენებულია");
    }
  }

  const model = await runUniqueCheckedWrite(
    () =>
      modelsRepository.update(id, {
        ...(input.brandId !== undefined ? { brandId: input.brandId } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
      }),
    "slug",
    "ამ მარკაზე ეს slug უკვე გამოყენებულია",
  );
  invalidateVehicleCatalogOptions();
  // A vehicle listing's category is its model's — moving the model moves
  // its listings' counts to another category.
  if (input.categoryId !== undefined && input.categoryId !== existing.categoryId) {
    invalidateCategoryItemCounts();
  }
  return toResponse(model);
}

export async function deleteModel(id: number) {
  const existing = await modelsRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "მოდელი ვერ მოიძებნა");
  }

  try {
    await deleteUnlessPromoScoped({
      lockSql: Prisma.sql`SELECT "id" FROM "cla"."Model" WHERE "id" = ${id} FOR UPDATE`,
      promoWhere: { modelId: id },
      remove: (tx) => tx.model.delete({ where: { id } }),
      entityLabel: "მოდელი",
    });
    invalidateVehicleCatalogOptions();
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new ApiError(
        400,
        "მოდელი გამოიყენება ტექნიკის კატალოგში, ჯერ წაშალეთ დამოკიდებული ჩანაწერები",
      );
    }
    throw error;
  }
}
