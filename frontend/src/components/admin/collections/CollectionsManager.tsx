"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { RowActions } from "@/components/shared/RowActions";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { deleteCollection, listCollections, type Collection } from "@/lib/api/collections";
import type { Category } from "@/lib/api/categories";
import type { ProductBrand } from "@/lib/api/product-brands";
import { ApiRequestError } from "@/lib/api/client";
import { CollectionFormModal } from "./CollectionFormModal";
import { revalidatePublicCache } from "@/lib/api/revalidate";

// Why a collection is (not) showing — isLive comes from the backend, the
// rest only explains the "not live" case.
function statusBadge(collection: Collection) {
  const today = new Date().toISOString().slice(0, 10);
  const [label, className] = collection.isLive
    ? ["აქტიური", "bg-green-500/15 text-success"]
    : !collection.isActive
      ? ["გამორთული", "bg-muted text-muted-foreground"]
      : collection.endDate && collection.endDate < today
        ? ["ვადაგასული", "bg-destructive/10 text-destructive"]
        : ["დაგეგმილი", "bg-primary/15 text-primary-text"];
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${className}`}>{label}</span>;
}

function rulesSummary(collection: Collection): string {
  const parts: string[] = [];
  if (collection.categories.length > 0) parts.push(`${collection.categories.length} კატეგორია`);
  if (collection.brandIds.length > 0) parts.push(`${collection.brandIds.length} ბრენდი ყველგან`);
  if (collection.newSince) parts.push(`${collection.newSince}-დან`);
  if (collection.onSaleOnly) parts.push("მხოლოდ ფასდაკლებული");
  if (collection.products.length > 0) parts.push(`${collection.products.length} ხელით`);
  if (parts.length === 0 || (parts.length === 1 && collection.onSaleOnly)) {
    return collection.onSaleOnly ? "ყველა ფასდაკლებული" : "ცარიელი";
  }
  return parts.join(" · ");
}

const columns: DataTableColumn<Collection>[] = [
  {
    header: "სახელი",
    render: (collection) => (
      <div>
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {collection.name.ka}
          {collection.showInHeader && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white"
              style={{ backgroundColor: collection.headerColor ?? "#d62828" }}
            >
              ჰედერში
            </span>
          )}
        </p>
        <p className="font-mono text-xs text-muted-foreground">/collections/{collection.slug}</p>
      </div>
    ),
  },
  { header: "შემადგენლობა", render: rulesSummary, cellClassName: "text-muted-foreground" },
  {
    header: "პერიოდი",
    render: (collection) =>
      collection.startDate || collection.endDate
        ? `${collection.startDate ?? "…"} — ${collection.endDate ?? "უვადო"}`
        : "უვადო",
    cellClassName: "text-muted-foreground",
  },
  { header: "სტატუსი", render: statusBadge },
];

export function CollectionsManager({
  initialCollections,
  categories,
  productBrands,
}: {
  initialCollections: Collection[];
  categories: Category[];
  productBrands: ProductBrand[];
}) {
  const [collections, setCollections] = useState(initialCollections);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Collection | null>(null);
  const [deleting, setDeleting] = useState<Collection | null>(null);

  async function refresh() {
    try {
      setCollections(await listCollections());
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "სიის განახლება ვერ მოხერხდა");
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">კოლექციები</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            პროდუქტების შერჩეული ნაკრები საკუთარი გვერდით (მაგ. „Alpinestars-ის ახალი კოლექცია“). სლაიდერზე
            გასატანად შექმენით „კოლექციის“ ტიპის სლაიდი მთავარი გვერდის სერვისში.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
          className="shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          + კოლექციის დამატება
        </button>
      </div>

      <div className="mt-6">
        <DataTable
          columns={columns}
          data={collections}
          totalCount={collections.length}
          getRowKey={(collection) => collection.id}
          emptyMessage="კოლექცია ჯერ არ არსებობს"
          actions={(collection) => (
            <RowActions
              onView={
                collection.isLive
                  ? () => window.open(`/ka/collections/${collection.slug}`, "_blank", "noopener")
                  : undefined
              }
              onEdit={() => {
                setEditing(collection);
                setFormOpen(true);
              }}
              onDelete={() => setDeleting(collection)}
            />
          )}
        />
      </div>

      <CollectionFormModal
        key={`${editing?.id ?? "new"}-${formOpen}`}
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={() => void refresh()}
        collection={editing}
        categories={categories}
        productBrands={productBrands}
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="კოლექციის წაშლა"
        message={
          <>
            დარწმუნებული ხართ, რომ გსურთ წაშალოთ კოლექცია{" "}
            <span className="font-semibold text-foreground">{deleting?.name.ka}</span>? მასთან ერთად წაიშლება მისი
            სლაიდებიც. პროდუქტები არ წაიშლება. ამ მოქმედების გაუქმება შეუძლებელია.
          </>
        }
        successMessage="კოლექცია წაიშალა"
        onConfirm={async () => {
          if (!deleting) return;
          await deleteCollection(deleting.id);
          void revalidatePublicCache("collection-header");
          await refresh();
        }}
      />
    </div>
  );
}
