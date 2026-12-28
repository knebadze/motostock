// Public pages that have an admin-managed photo gallery (GalleryImage.page).
// To give another page a gallery: add its key here, its admin label in the
// frontend (components/admin/gallery/gallery-pages.ts), and render
// getPublicGalleryFromServer("<KEY>") on that page — no migration needed.
export const GALLERY_PAGES = ["ABOUT", "SERVICE", "DRIVE"] as const;
export type GalleryPage = (typeof GALLERY_PAGES)[number];
