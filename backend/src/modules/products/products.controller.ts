import { generateProductImportTemplate } from "./products-import-template.service.js";
import { bulkImportProducts } from "./products-bulk-import.service.js";
import type { Request, Response } from "express";
import { ApiError } from "../../lib/ApiError.js";
import { resolveProductViewOwner } from "../product-views/product-views.middleware.js";
import { recordProductView } from "../product-views/product-views.service.js";
import * as productsService from "./products.service.js";
import type {
  CheckCompatibilityInput,
  CreateProductInput,
  PopularProductsQuery,
  ProductBrandFacetsQuery,
  ProductImportTemplateQuery,
  ProductPickerQuery,
  ProductCategoryFacetsQuery,
  ProductDetailQuery,
  ProductListQuery,
  ProductSlugParam,
  UpdateProductInput,
} from "./products.schema.js";

export async function list(req: Request<unknown, unknown, unknown, ProductListQuery>, res: Response) {
  const result = await productsService.listProducts(req.query);
  res.status(200).json(result);
}

export async function getCategoryFacets(
  req: Request<unknown, unknown, unknown, ProductCategoryFacetsQuery>,
  res: Response,
) {
  const items = await productsService.listProductCategoryFacets(req.query);
  res.status(200).json({ items });
}

export async function getBrandFacets(
  req: Request<unknown, unknown, unknown, ProductBrandFacetsQuery>,
  res: Response,
) {
  const items = await productsService.listProductBrandFacets(req.query);
  res.status(200).json({ items });
}

export async function getPopular(
  req: Request<unknown, unknown, unknown, PopularProductsQuery>,
  res: Response,
) {
  const items = await productsService.listPopularProducts(req.query.limit ?? 10);
  res.status(200).json({ items });
}

export async function checkCompatibility(
  req: Request<unknown, unknown, CheckCompatibilityInput>,
  res: Response,
) {
  const compatibleProductIds = await productsService.checkProductsCompatibility(
    req.body.productIds,
    req.body.vehicleCatalogId,
  );
  res.status(200).json({ compatibleProductIds });
}

export async function sitemap(_req: Request, res: Response) {
  const items = await productsService.listProductSitemapEntries();
  res.status(200).json({ items });
}

export async function getOne(req: Request, res: Response) {
  const item = await productsService.getProduct(Number(req.params.id));
  res.status(200).json({ item });
}

export async function getBySlug(
  req: Request<ProductSlugParam, unknown, unknown, ProductDetailQuery>,
  res: Response,
) {
  // Owner resolution mutates cookies on `res`, so it must finish before the
  // response is sent below — run alongside the product read, not after it
  // (its auth/session lookups don't depend on the product). The view write
  // itself is fire-and-forget (not awaited) — a view-tracking failure must
  // never turn a successful product page load into an error response.
  // Same cast reasoning as product-views.controller.ts's getRecentlyViewed.
  const [item, owner] = await Promise.all([
    productsService.getProductDetail(req.params.slug, req.query.vehicleCatalogId),
    resolveProductViewOwner(req as unknown as Request, res),
  ]);
  recordProductView(owner, item.id).catch(() => {});

  res.status(200).json({ item });
}

export async function getDetailAdmin(req: Request, res: Response) {
  const item = await productsService.getProductDetailAdmin(Number(req.params.id));
  res.status(200).json({ item });
}

export async function create(
  req: Request<unknown, unknown, CreateProductInput>,
  res: Response,
) {
  const item = await productsService.createProduct(req.body);
  res.status(201).json({ item });
}

export async function update(
  req: Request<{ id: string }, unknown, UpdateProductInput>,
  res: Response,
) {
  const item = await productsService.updateProduct(Number(req.params.id), req.body);
  res.status(200).json({ item });
}

export async function remove(req: Request, res: Response) {
  await productsService.deleteProduct(Number(req.params.id));
  res.status(204).send();
}

export async function uploadImage(req: Request, res: Response) {
  if (!req.file) {
    throw new ApiError(400, "სურათი არ არის მიბმული");
  }
  const item = await productsService.setProductImage(Number(req.params.id), req.file);
  res.status(200).json({ item });
}

export async function downloadImportTemplate(
  req: Request<unknown, unknown, unknown, Partial<ProductImportTemplateQuery>>,
  res: Response,
) {
  const buffer = await generateProductImportTemplate(Number(req.query.categoryId));
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", 'attachment; filename="products-template.xlsx"');
  res.send(buffer);
}

export async function bulkImport(req: Request, res: Response) {
  if (!req.file) {
    throw new ApiError(400, "ფაილი არ არის მიბმული");
  }
  const result = await bulkImportProducts(req.file.buffer);
  res.status(200).json(result);
}

export async function picker(req: Request, res: Response) {
  const items = await productsService.searchProductsForPicker(req.query as unknown as ProductPickerQuery);
  res.status(200).json({ items });
}

export async function fits(req: Request, res: Response) {
  const { vehicleCatalogId, ids } = req.query as unknown as { vehicleCatalogId: number; ids: number[] };
  const productIds = await productsService.listFittingProductIds(vehicleCatalogId, ids);
  res.status(200).json({ productIds });
}

export async function facetCounts(req: Request, res: Response) {
  const counts = await productsService.getProductFacetCounts(req.query as unknown as ProductListQuery);
  res.status(200).json(counts);
}
