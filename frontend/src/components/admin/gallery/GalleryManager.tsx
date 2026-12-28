"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Select } from "@/components/shared/Select";
import { Toggle } from "@/components/shared/Toggle";
import { useOptimisticToggle } from "@/components/shared/useOptimisticToggle";
import { ApiRequestError, resolveMediaUrl } from "@/lib/api/client";
import {
  deleteGalleryImage,
  listGalleryImages,
  reorderGalleryImages,
  replaceGalleryImage,
  updateGalleryImage,
  uploadGalleryImages,
  type GalleryImage,
  type GalleryPage,
} from "@/lib/api/gallery-images";
import { GALLERY_PAGES, GALLERY_PAGE_INFO } from "./gallery-pages";

// Same limits as the backend (gallery-images.routes.ts + upload.middleware.ts)
// — checked here too so the admin gets a clear message before uploading.
const MAX_FILES_PER_UPLOAD = 10;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

const pageOptions = GALLERY_PAGES.map((page) => ({ value: page, label: GALLERY_PAGE_INFO[page].label }));

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiRequestError ? error.message : fallback;
}

// /admin/gallery — every public page gallery in one place: upload photos to
// a chosen page, then per page reorder (drag), hide, move to another page,
// replace or delete them.
export function GalleryManager({ initialImages }: { initialImages: GalleryImage[] }) {
  const [images, setImages] = useState(initialImages);
  const [activePage, setActivePage] = useState<GalleryPage>(GALLERY_PAGES[0]);
  const [uploadPage, setUploadPage] = useState<GalleryPage>(GALLERY_PAGES[0]);
  const [files, setFiles] = useState<File[]>([]);
  // Bumped to clear the native file input after an upload.
  const [fileInputKey, setFileInputKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<GalleryImage | null>(null);
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const replaceTargetRef = useRef<number | null>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const pageImages = images
    .filter((image) => image.page === activePage)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);

  async function refresh() {
    try {
      setImages(await listGalleryImages());
    } catch (error) {
      toast.error(errorMessage(error, "სიის განახლება ვერ მოხერხდა"));
    }
  }

  const handleToggleActive = useOptimisticToggle(images, setImages, updateGalleryImage);

  function handleFilesChange(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    if (picked.length > MAX_FILES_PER_UPLOAD) {
      toast.error(`ერთ ჯერზე მაქსიმუმ ${MAX_FILES_PER_UPLOAD} ფოტოს ატვირთვაა შესაძლებელი`);
      setFiles([]);
      setFileInputKey((key) => key + 1);
      return;
    }
    const tooLarge = picked.filter((file) => file.size > MAX_FILE_BYTES);
    if (tooLarge.length > 0) {
      toast.error(`ფოტო 5 MB-ზე დიდია: ${tooLarge.map((file) => file.name).join(", ")}`);
      setFiles([]);
      setFileInputKey((key) => key + 1);
      return;
    }
    setFiles(picked);
  }

  async function handleUpload() {
    if (files.length === 0) return;
    setUploading(true);
    try {
      setImages(await uploadGalleryImages(uploadPage, files));
      toast.success(files.length === 1 ? "ფოტო აიტვირთა" : `${files.length} ფოტო აიტვირთა`);
      setFiles([]);
      setFileInputKey((key) => key + 1);
      setActivePage(uploadPage);
    } catch (error) {
      toast.error(errorMessage(error, "ატვირთვა ვერ მოხერხდა"));
    } finally {
      setUploading(false);
    }
  }

  async function handleMove(image: GalleryImage, page: GalleryPage) {
    if (page === image.page) return;
    setBusyId(image.id);
    try {
      await updateGalleryImage(image.id, { page });
      await refresh();
      toast.success(`ფოტო გადავიდა: ${GALLERY_PAGE_INFO[page].label}`);
    } catch (error) {
      toast.error(errorMessage(error, "გადატანა ვერ მოხერხდა"));
    } finally {
      setBusyId(null);
    }
  }

  function startReplace(image: GalleryImage) {
    replaceTargetRef.current = image.id;
    replaceInputRef.current?.click();
  }

  async function handleReplaceFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const id = replaceTargetRef.current;
    event.target.value = "";
    if (!file || id === null) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error("ფოტო 5 MB-ზე დიდია");
      return;
    }
    setBusyId(id);
    try {
      const updated = await replaceGalleryImage(id, file);
      setImages((current) => current.map((image) => (image.id === id ? updated : image)));
      toast.success("ფოტო შეიცვალა");
    } catch (error) {
      toast.error(errorMessage(error, "ფოტოს შეცვლა ვერ მოხერხდა"));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDrop(targetId: number) {
    const currentDraggedId = draggedId;
    setDraggedId(null);
    if (currentDraggedId === null || currentDraggedId === targetId) return;

    const order = pageImages.map((image) => image.id);
    const fromIndex = order.indexOf(currentDraggedId);
    const toIndex = order.indexOf(targetId);
    if (fromIndex === -1 || toIndex === -1) return;
    const nextOrder = [...order];
    nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, currentDraggedId);

    const previous = images;
    const nextSort = new Map(nextOrder.map((id, index) => [id, index]));
    setImages((current) =>
      current.map((image) => (nextSort.has(image.id) ? { ...image, sortOrder: nextSort.get(image.id)! } : image)),
    );
    try {
      setImages(await reorderGalleryImages(activePage, nextOrder));
    } catch (error) {
      setImages(previous);
      toast.error(errorMessage(error, "დალაგების შენახვა ვერ მოხერხდა"));
    }
  }

  return (
    <div>
      <h2 className="text-xl font-bold tracking-tight">გალერეა</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        ატვირთეთ ფოტოები და მიუთითეთ გვერდი, რომლის გალერეაშიც უნდა გამოჩნდეს. გვერდზე გალერეა მხოლოდ მაშინ ჩანს,
        როცა მას ერთი აქტიური ფოტო მაინც აქვს.
      </p>

      {/* Upload */}
      <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <p className="font-semibold">ფოტოების ატვირთვა</p>
        <div className="grid gap-4 md:grid-cols-[16rem_1fr_auto] md:items-end">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="gallery-upload-page" className="text-sm font-medium">
              გვერდი
            </label>
            <Select
              id="gallery-upload-page"
              options={pageOptions}
              value={uploadPage}
              onChange={(value) => setUploadPage(value as GalleryPage)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="gallery-upload-files" className="text-sm font-medium">
              ფოტოები (მაქს. {MAX_FILES_PER_UPLOAD} ერთ ჯერზე, თითო 5 MB-მდე)
            </label>
            <input
              key={fileInputKey}
              id="gallery-upload-files"
              type="file"
              accept="image/*"
              multiple
              onChange={handleFilesChange}
              className="text-sm text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-foreground hover:file:bg-border"
            />
          </div>
          <button
            type="button"
            onClick={handleUpload}
            disabled={files.length === 0 || uploading}
            className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading ? "იტვირთება…" : files.length > 1 ? `ატვირთვა (${files.length})` : "ატვირთვა"}
          </button>
        </div>
        <p className="text-xs text-muted-foreground">გამოჩნდება: {GALLERY_PAGE_INFO[uploadPage].where}</p>
      </div>

      {/* Page tabs */}
      <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="გვერდები">
        {GALLERY_PAGES.map((page) => {
          const count = images.filter((image) => image.page === page).length;
          const selected = page === activePage;
          return (
            <button
              key={page}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActivePage(page)}
              className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors ${
                selected
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-foreground hover:border-primary"
              }`}
            >
              {GALLERY_PAGE_INFO[page].label} ({count})
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {GALLERY_PAGE_INFO[activePage].where}. გადაათრიეთ ფოტოები თანმიმდევრობის შესაცვლელად.
      </p>

      {/* One shared hidden input for "შეცვლა" on any card. */}
      <input ref={replaceInputRef} type="file" accept="image/*" className="hidden" onChange={handleReplaceFile} />

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {pageImages.length === 0 && (
          <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground sm:col-span-2 xl:col-span-3">
            ამ გვერდის გალერეაში ფოტო არ არის — გვერდზე გალერეა დამალულია
          </p>
        )}

        {pageImages.map((image, index) => {
          const src = resolveMediaUrl(image.imageUrl);
          const busy = busyId === image.id;
          return (
            <div
              key={image.id}
              draggable={!busy}
              onDragStart={() => setDraggedId(image.id)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => handleDrop(image.id)}
              className={`flex cursor-grab flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm active:cursor-grabbing ${
                busy ? "opacity-60" : ""
              } ${draggedId === image.id ? "ring-2 ring-primary" : ""}`}
            >
              <div className="relative aspect-video bg-muted">
                {src && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt="" className={`size-full object-cover ${image.isActive ? "" : "grayscale"}`} />
                )}
                <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
                  {index + 1}
                </span>
                {!image.isActive && (
                  <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
                    დამალული
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-3 p-3">
                <div className="flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Toggle
                      checked={image.isActive}
                      onChange={(checked) => handleToggleActive(image, checked)}
                      disabled={busy}
                      label={`ფოტო ${index + 1} — აქტიურობა`}
                    />
                    აქტიური
                  </label>
                  <div className="w-40">
                    <Select
                      ariaLabel={`ფოტო ${index + 1} — გვერდი`}
                      options={pageOptions}
                      value={image.page}
                      disabled={busy}
                      onChange={(value) => handleMove(image, value as GalleryPage)}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => startReplace(image)}
                    disabled={busy}
                    className="rounded-full px-3 py-1.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                  >
                    ფოტოს შეცვლა
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(image)}
                    disabled={busy}
                    className="rounded-full px-3 py-1.5 text-sm font-semibold text-destructive transition-colors hover:bg-red-500/10 disabled:opacity-50"
                  >
                    წაშლა
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="ფოტოს წაშლა"
        message="დარწმუნებული ხართ, რომ გსურთ ამ ფოტოს წაშლა? ამ მოქმედების გაუქმება შეუძლებელია."
        successMessage="ფოტო წაიშალა"
        onConfirm={async () => {
          if (!deleting) return;
          await deleteGalleryImage(deleting.id);
          await refresh();
        }}
      />
    </div>
  );
}
