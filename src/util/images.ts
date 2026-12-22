import http from 'node:http';
import url from 'node:url';
import async from 'async';

export interface RecipeImage {
  src?: string;
  data?: string; // base64
}

interface WithImage {
  image?: RecipeImage;
}

interface RecipeImages extends WithImage {
  notes?: WithImage[];
  procedures?: WithImage[];
}

export function downloadImage(
  src: string,
  callback: (err: Error | null, base64: string) => void,
): void {
  if (src.startsWith('//')) {
    src = src.replace('//', 'http://');
  }
  const { hostname, pathname } = url.parse(src);
  const request = http.request({
    port: 80,
    host: hostname,
    method: 'GET',
    path: pathname,
  });

  request.end();
  request.on('response', (response) => {
    let body = '';

    response.setEncoding('binary');
    response.on('end', () => {
      callback(null, Buffer.from(body, 'binary').toString('base64'));
    });
    response.on('data', (chunk: string) => {
      if (response.statusCode === 200) {
        body += chunk;
      }
    });
  });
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

// download all images
export function downloadAllImages(
  images: readonly RecipeImage[],
  callback?: (err?: unknown) => void,
): void {
  async.forEach(
    images,
    (image, done) => {
      if (!image.src) {
        done();
        return;
      }
      downloadImage(image.src, (err, base64) => {
        if (!err) {
          console.log('Downloaded: ' + image.src);
        }
        image.data = base64;
        done();
      });
    },
    callback,
  );
}
