import { getGalleryImagesFromServer } from "@/lib/api/server";
import { GalleryManager } from "@/components/admin/gallery/GalleryManager";

export default async function GalleryPage() {
  const images = await getGalleryImagesFromServer();
  return <GalleryManager initialImages={images} />;
}
