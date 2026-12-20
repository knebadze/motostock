import { getCategoriesFromServer, getCollectionsFromServer, getProductBrandsFromServer } from "@/lib/api/server";
import { CollectionsManager } from "@/components/admin/collections/CollectionsManager";

export default async function CollectionsPage() {
  const [collections, categories, productBrands] = await Promise.all([
    getCollectionsFromServer(),
    getCategoriesFromServer(),
    getProductBrandsFromServer(),
  ]);
  return (
    <CollectionsManager initialCollections={collections} categories={categories} productBrands={productBrands} />
  );
}
