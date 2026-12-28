import type { CarouselImage } from "@/components/shared/ImageCarousel";
import { resolveMediaUrl } from "@/lib/api/client";
import type { GalleryImage } from "@/lib/api/gallery-images";

// A page's admin-managed gallery (getPublicGalleryFromServer) as the
// ImageCarousel's slides — `alt` numbers them ("photo 1", ...), as before.
export function toCarouselImages(images: GalleryImage[], alt: (number: number) => string): CarouselImage[] {
  return images.flatMap((image, index) => {
    const src = resolveMediaUrl(image.imageUrl);
    return src ? [{ src, alt: alt(index + 1) }] : [];
  });
}
