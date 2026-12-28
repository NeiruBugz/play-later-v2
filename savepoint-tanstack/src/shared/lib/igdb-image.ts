import { buildCoverImageUrl, type IgdbCoverSize } from "@continue/core/igdb";

export { buildCoverImageUrl, type IgdbCoverSize } from "@continue/core/igdb";
export function buildScreenshotUrl(
  imageId: string | null | undefined,
  size: IgdbCoverSize = "t_1080p"
): string | null {
  return buildCoverImageUrl(imageId, size);
}

export interface CoverImageProps {
  src: string;
  srcSet: string | undefined;
}

const DENSE_DISPLAY_SIZE: Partial<Record<IgdbCoverSize, IgdbCoverSize>> = {
  t_cover_small: "t_cover_big",
  t_cover_big: "t_cover_big_2x",
};

export function buildCoverImageProps(
  coverImage: string | null | undefined,
  size: IgdbCoverSize = "t_cover_big"
): CoverImageProps | null {
  const src = buildCoverImageUrl(coverImage, size);
  if (!src) return null;
  const denseSize = DENSE_DISPLAY_SIZE[size];
  const srcDense = denseSize ? buildCoverImageUrl(coverImage, denseSize) : null;
  return {
    src,
    srcSet:
      srcDense && srcDense !== src ? `${src} 1x, ${srcDense} 2x` : undefined,
  };
}

export function buildScreenshotThumbUrl(
  imageId: string | null | undefined
): string | null {
  return buildScreenshotUrl(imageId, "t_screenshot_med");
}
