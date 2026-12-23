import { ApiError } from "../../lib/ApiError.js";
import { isForeignKeyViolation } from "../../lib/prismaErrors.js";
import { categoriesRepository } from "../categories/categories.repository.js";
import { unitsRepository } from "../units/units.repository.js";
import { attributesRepository } from "./attributes.repository.js";
import type {
  AttributeValueTypeInput,
  CreateAttributeInput,
  UpdateAttributeInput,
} from "./attributes.schema.js";
import { getCategoryTree } from "../categories/category-tree-cache.js";
import { deleteUnlessPromoScoped } from "../../lib/promo-scope-guard.js";
import { Prisma } from "../../generated/prisma/index.js";

type NamedRefRow = { id: number; nameKa: string; nameEn: string; nameRu: string; slug: string };
type UnitRefRow = {
  id: number;
  nameKa: string;
  nameEn: string;
  nameRu: string;
  abbreviationKa: string;
  abbreviationEn: string;
  abbreviationRu: string;
};

type AttributeRow = {
  id: number;
  category: NamedRefRow;
  nameKa: string;
  nameEn: string;
  nameRu: string;
  valueType: AttributeValueTypeInput;
  required: boolean;
  unit: UnitRefRow | null;
  createdAt: Date;
  updatedAt: Date;
};

function toNamedRef(row: NamedRefRow) {
  return { id: row.id, name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu }, slug: row.slug };
}

function toUnitRef(row: UnitRefRow) {
  return {
    id: row.id,
    name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu },
    abbreviation: { ka: row.abbreviationKa, en: row.abbreviationEn, ru: row.abbreviationRu },
  };
}

function toResponse(row: AttributeRow) {
  return {
    id: row.id,
    category: toNamedRef(row.category),
    name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu },
    valueType: row.valueType,
    required: row.required,
    unit: row.unit ? toUnitRef(row.unit) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// Walks parentId up to the root and returns [categoryId, ...ancestorIds] —
// so an attribute defined on a parent category (e.g. "მასალა" on
// "ეკიპირება") is inherited by every descendant category. One findMany()
// call builds an id -> parentId map in memory, then walks up locally — no
// per-tree-level round trip. Mirrors categories.service.ts's
// resolveCategoryAndDescendantIds (the same "one findMany, walk in memory"
// shape for the opposite direction); this function used to do exactly the
// per-level `categoriesRepository.findById` round trips that one already
// avoided, and every caller of THIS function (category-filters,
// vehicle-category-filters, recommendations' per-garage-vehicle fan-out)
// was paying one query per category-tree depth on every call.
export async function resolveCategoryAndAncestorIds(categoryId: number): Promise<number[]> {
  const allCategories = await getCategoryTree();
  const parentIdById = new Map(allCategories.map((category) => [category.id, category.parentId]));

  const ids: number[] = [];
  let currentId: number | null = categoryId;
  while (currentId !== null) {
    ids.push(currentId);
    currentId = parentIdById.get(currentId) ?? null;
  }
  return ids;
}

// The categories whose attributes apply to `categoryId` — like
// resolveCategoryAndAncestorIds, but the walk stops at the first category
// (itself included) with inheritsAttributes off, so that category's
// ancestors' attributes don't reach its subtree.
export async function resolveAttributeCategoryIds(categoryId: number): Promise<number[]> {
  const allCategories = await getCategoryTree();
  const byId = new Map(allCategories.map((category) => [category.id, category]));

  const ids: number[] = [];
  let current = byId.get(categoryId);
  while (current) {
    ids.push(current.id);
    if (!current.inheritsAttributes || current.parentId === null) break;
    current = byId.get(current.parentId);
  }
  return ids;
}

// Shared by category-filters and vehicle-category-filters — both list
// filters across [categoryId, ...ancestorIds] (as returned by
// resolveCategoryAndAncestorIds, ordered leaf-first/root-last) and want
// ancestor-defined (parent) filters to take priority over the browsed
// category's own, so broader/shared filters (set once high in the tree)
// consistently appear before more specific ones. Ties within the same
// category still resolve by the admin-configured sortOrder.
export function sortByAncestorPriority<T extends { categoryId: number; sortOrder: number }>(
  rows: T[],
  categoryIds: number[],
): T[] {
  const depthByCategoryId = new Map(categoryIds.map((id, index) => [id, index]));
  return [...rows].sort((a, b) => {
    const depthDiff =
      (depthByCategoryId.get(b.categoryId) ?? 0) - (depthByCategoryId.get(a.categoryId) ?? 0);
    return depthDiff !== 0 ? depthDiff : a.sortOrder - b.sortOrder;
  });
}

async function assertCategoryExists(categoryId: number) {
  const category = await categoriesRepository.findById(categoryId);
  if (!category) {
    throw new ApiError(400, "მითითებული კატეგორია არ არსებობს");
  }
}

async function assertUnitExists(unitId: number) {
  const unit = await unitsRepository.findById(unitId);
  if (!unit) {
    throw new ApiError(400, "მითითებული ერთეული არ არსებობს");
  }
}

// Every category below `categoryId` (not itself).
async function resolveDescendantIds(categoryId: number): Promise<number[]> {
  const allCategories = await getCategoryTree();
  const ids: number[] = [];
  let frontier = [categoryId];
  while (frontier.length > 0) {
    const children = allCategories.filter((category) => category.parentId != null && frontier.includes(category.parentId));
    frontier = children.map((category) => category.id).filter((id) => !ids.includes(id));
    ids.push(...frontier);
  }
  return ids;
}

export async function listAttributes(categoryId?: number, includeDescendants = false) {
  const categoryIds =
    categoryId != null
      ? [
          ...(await resolveAttributeCategoryIds(categoryId)),
          ...(includeDescendants ? await resolveDescendantIds(categoryId) : []),
        ]
      : undefined;
  const rows = await attributesRepository.findMany(categoryIds);
  return rows.map(toResponse);
}

export async function getAttribute(id: number) {
  const row = await attributesRepository.findById(id);
  if (!row) {
    throw new ApiError(404, "მახასიათებელი ვერ მოიძებნა");
  }
  return toResponse(row);
}

export async function createAttribute(input: CreateAttributeInput) {
  await assertCategoryExists(input.categoryId);
  if (input.unitId != null) {
    await assertUnitExists(input.unitId);
  }

  const row = await attributesRepository.create({
    categoryId: input.categoryId,
    nameKa: input.name.ka,
    nameEn: input.name.en,
    nameRu: input.name.ru,
    valueType: input.valueType,
    required: input.required ?? false,
    unitId: input.unitId ?? null,
  });
  return toResponse(row);
}

export async function updateAttribute(id: number, input: UpdateAttributeInput) {
  const existing = await attributesRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "მახასიათებელი ვერ მოიძებნა");
  }

  // Category is fixed after creation — the same policy products.service.ts's
  // updateProduct applies to a Product's own categoryId, for the mirror-image
  // reason: existing ProductAttributeValue rows were validated (and, for
  // required attributes, entered) against this attribute's *current*
  // category. Moving the attribute to a different category would silently
  // orphan every value already stored under the old category (dropped the
  // next time any of those products is saved, since buildAttributeValueWriteData
  // filters by applicability) and retroactively leave every existing product
  // already in the new category missing a value for a requirement it never
  // had a chance to fill in. An admin who needs this attribute somewhere else
  // creates a new one there instead.
  if (input.categoryId !== undefined && input.categoryId !== existing.category.id) {
    throw new ApiError(
      400,
      "მახასიათებლის კატეგორიის შეცვლა შეუძლებელია — საჭიროების შემთხვევაში შექმენით ახალი მახასიათებელი სწორი კატეგორიით",
      "ATTRIBUTE_CATEGORY_CHANGE_NOT_ALLOWED",
    );
  }
  if (input.unitId != null) {
    await assertUnitExists(input.unitId);
  }

  const row = await attributesRepository.update(id, {
    ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
    ...(input.name !== undefined
      ? { nameKa: input.name.ka, nameEn: input.name.en, nameRu: input.name.ru }
      : {}),
    ...(input.valueType !== undefined ? { valueType: input.valueType } : {}),
    ...(input.required !== undefined ? { required: input.required } : {}),
    ...(input.unitId !== undefined ? { unitId: input.unitId } : {}),
  });
  return toResponse(row);
}

export async function deleteAttribute(id: number) {
  const existing = await attributesRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "მახასიათებელი ვერ მოიძებნა");
  }

  try {
    // Its options go with it, so a code scoped to one of them counts too.
    await deleteUnlessPromoScoped({
      lockSql: Prisma.sql`SELECT "id" FROM "cla"."Attribute" WHERE "id" = ${id} FOR UPDATE`,
      promoWhere: { OR: [{ attributeId: id }, { attributeOption: { attributeId: id } }] },
      remove: (tx) => tx.attribute.delete({ where: { id } }),
      entityLabel: "მახასიათებელი",
    });
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new ApiError(
        400,
        "მახასიათებელი გამოიყენება პროდუქტებში, ჯერ წაშალეთ დამოკიდებული მონაცემები",
      );
    }
    throw error;
  }
}
