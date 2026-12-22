/**
 * The part of a `Response` that the scrapers use. It is declared here so that the
 * published types need neither the DOM library nor `@types/node`.
 */
export interface FetchResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly headers: { get(name: string): string | null };
  readonly body: {
    getReader(): {
      read(): Promise<{ done: boolean; value?: Uint8Array }>;
      cancel(): Promise<unknown>;
    };
  } | null;
}

/** The global `AbortSignal`, if the libraries of your project declare it. */
export type FetchSignal = typeof globalThis extends {
  AbortSignal: { prototype: infer Signal };
}
  ? Signal
  : { readonly aborted: boolean };

/** The part of the global `fetch` that the scrapers use. */
export type Fetch = (
  url: string,
  init: { signal: FetchSignal },
) => Promise<FetchResponse>;

export interface FetchOptions {
  /** Replaces the global `fetch`. */
  fetch?: Fetch;
  /** The time limit of a request, including its body. The default is 30 seconds. */
  timeoutMs?: number;
  /** The size limit of a body. The default is 10 MiB, or 20 MiB for an image. */
  maxBytes?: number;
}

export const MEBIBYTE = 1024 * 1024;

async function readBody(
  url: string,
  body: FetchResponse['body'],
  maxBytes: number,
): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error(`${url} is larger than ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

// Rejects on an error status, as well as when the request fails, takes too long or
// returns too much.
export async function fetchBytes(
  url: string,
  {
    fetch = globalThis.fetch,
    timeoutMs = 30_000,
    maxBytes = 10 * MEBIBYTE,
  }: FetchOptions = {},
): Promise<{ bytes: Buffer; contentType: string | null }> {
  if (!/^https?:$/.test(URL.parse(url)?.protocol ?? '')) {
    throw new Error(`${url} is not an http or https URL`);
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    throw new Error(`${url} returned status ${response.status}`);
  }
  return {
    bytes: await readBody(url, response.body, maxBytes),
    contentType: response.headers.get('content-type'),
  };
}

function findCharset(bytes: Buffer, contentType: string | null): string {
  // A byte order mark wins over both declarations.
  if (bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))) {
    return 'utf-8';
  }
  const header = contentType?.match(/;\s*charset\s*=\s*["']?([^\s"';]+)/i);
  if (header) return header[1];

  // Browsers also look for the tag in the first 1024 bytes only.
  const meta = bytes
    .toString('latin1', 0, 1024)
    .match(/<meta\b[^>]*?\bcharset\s*=\s*["']?\s*([^\s"'/>;]+)/i);
  // The tag was readable as ASCII, so the page cannot be UTF-16.
  return meta && !/^utf-16/i.test(meta[1]) ? meta[1] : 'utf-8';
}

// Decode a page with the charset that its header or its <meta> tag declares.
export function decodePage(bytes: Buffer, contentType: string | null): string {
  try {
    return new TextDecoder(findCharset(bytes, contentType)).decode(bytes);
  } catch {
    // The declared charset does not exist.
    return new TextDecoder().decode(bytes);
  }
}
