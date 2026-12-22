import { fetchBytes, type FetchOptions, MEBIBYTE } from './fetch';

export interface RecipeImage {
  src?: string;
  /** The content in base64. */
  data?: string;
}

interface WithImage {
  image?: RecipeImage;
}

interface RecipeImages extends WithImage {
  notes?: WithImage[];
  procedures?: WithImage[];
}

// Returns the image in base64.
export async function downloadImage(
  src: string,
  options: FetchOptions = {},
): Promise<string> {
  const url = src.startsWith('//') ? 'http:' + src : src;
  const { bytes } = await fetchBytes(url, {
    ...options,
    maxBytes: options.maxBytes ?? 20 * MEBIBYTE,
  });
  return bytes.toString('base64');
}

// collate all images
export function collateAllImages(
  items: readonly RecipeImages[] | null | undefined,
): RecipeImage[] {
  return (items || [])
    .flatMap((item) => [
      item,
      ...(item.notes || []),
      ...(item.procedures || []),
    ])
    .flatMap(({ image }) => (image && image.src ? [image] : []));
}

// Set `data` of each image. An image that cannot be downloaded is reported and
// left without `data`, because the recipe is still useful.
export async function downloadAllImages(
  images: readonly RecipeImage[],
  options?: FetchOptions,
): Promise<void> {
  await Promise.all(
    images.map(async (image) => {
      if (!image.src) return;
      try {
        image.data = await downloadImage(image.src, options);
        console.log('Downloaded: ' + image.src);
      } catch (err) {
        console.error(`Could not download ${image.src}: ${err}`);
      }
    }),
  );
}
