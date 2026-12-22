"use client";

import { useEffect, useId, useMemo } from "react";
import { toast } from "sonner";

export const MAX_ATTACHED_PHOTOS = 3;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

// Up to 3 photos attached to a public request form (special order, workshop
// booking): an "attach" field, thumbnails with remove buttons. The parent
// holds the files and sends them as multipart "images".
export function PhotoAttachments({
  images,
  onChange,
  inputClassName,
  labels,
}: {
  images: File[];
  onChange: (images: File[]) => void;
  // The form's own input style, so the attach field matches the others.
  inputClassName: string;
  labels: {
    add: (count: number, max: number) => string;
    remove: (number: number) => string;
    tooLarge: string;
  };
}) {
  const fileInputId = useId();

  // Object URLs for the thumbnails, released when the selection changes.
  const previews = useMemo(() => images.map((image) => URL.createObjectURL(image)), [images]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  function addImages(files: FileList | null) {
    if (!files) return;
    const picked = [...files].filter((file) => file.type.startsWith("image/"));
    if (picked.some((file) => file.size > MAX_PHOTO_BYTES)) toast.error(labels.tooLarge);
    const accepted = picked.filter((file) => file.size <= MAX_PHOTO_BYTES);
    onChange([...images, ...accepted].slice(0, MAX_ATTACHED_PHOTOS));
  }

  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={fileInputId}
        className={`${inputClassName} flex cursor-pointer items-center gap-3 text-muted-foreground hover:border-primary ${
          images.length >= MAX_ATTACHED_PHOTOS ? "pointer-events-none opacity-50" : ""
        }`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2}>
          <path
            d="m21.4 11.6-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.7 3.7 0 0 1 5.2 5.2l-8.5 8.5a1.8 1.8 0 0 1-2.6-2.6l7.8-7.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {labels.add(images.length, MAX_ATTACHED_PHOTOS)}
      </label>
      <input
        id={fileInputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        className="sr-only"
        onChange={(event) => {
          addImages(event.target.files);
          event.target.value = "";
        }}
      />
      {previews.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {previews.map((url, index) => (
            <li key={url} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL preview */}
              <img src={url} alt="" className="size-16 rounded-lg border border-border object-cover" />
              <button
                type="button"
                onClick={() => onChange(images.filter((_, i) => i !== index))}
                aria-label={labels.remove(index + 1)}
                className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-foreground text-xs text-background"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
