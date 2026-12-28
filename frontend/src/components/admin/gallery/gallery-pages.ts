import type { GalleryPage } from "@/lib/api/gallery-images";

// Admin labels for the backend's GALLERY_PAGES (gallery-pages.ts there) —
// a new page's gallery is added in both lists. `Record` makes TypeScript
// flag a key missing here once the backend's list (via api:types) grows.
export const GALLERY_PAGE_INFO: Record<GalleryPage, { label: string; where: string }> = {
  ABOUT: { label: "ჩვენს შესახებ", where: "/about — „ჩვენს შესახებ“ გვერდის გალერეა" },
  SERVICE: { label: "სერვისი", where: "/service — „ჩვენი სახელოსნო“ გალერეა" },
  DRIVE: { label: "Drive", where: "/drive — „ჩვენი სივრცე“ გალერეა" },
};

export const GALLERY_PAGES = Object.keys(GALLERY_PAGE_INFO) as GalleryPage[];
