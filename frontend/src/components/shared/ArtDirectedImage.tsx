import { getImageProps } from "next/image";

// A full-bleed (fill) image with a separate phone-only version: <picture>
// so each device downloads just its own file (phones below `sm` = 640px get
// mobileUrl, wider screens desktopUrl) — two <Image>s toggled by CSS would
// make both download. fetchPriority instead of `preload`: a <link
// rel=preload> can only point at one of the two, so it would fetch the
// wrong one on half the devices. Used by the hero slider and the collection
// page banner.
export function ArtDirectedImage({
  desktopUrl,
  mobileUrl,
  priority,
  className = "object-cover",
}: {
  desktopUrl: string | null;
  mobileUrl: string;
  priority: boolean;
  className?: string;
}) {
  const common = { alt: "", fill: true, sizes: "100vw" } as const;
  const desktopSrcSet = desktopUrl ? getImageProps({ ...common, src: desktopUrl }).props.srcSet : undefined;
  const { props: mobileProps } = getImageProps({
    ...common,
    src: mobileUrl,
    loading: priority ? "eager" : "lazy",
    fetchPriority: priority ? "high" : undefined,
  });
  return (
    <picture>
      {desktopSrcSet && <source media="(min-width: 640px)" srcSet={desktopSrcSet} sizes="100vw" />}
      <img {...mobileProps} alt="" className={className} />
    </picture>
  );
}
