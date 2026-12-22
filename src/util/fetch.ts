/**
 * The part of a `Response` that the scrapers use. It is declared here so that the
 * published types need neither the DOM library nor `@types/node`.
 */
export interface FetchResponse {
  readonly ok: boolean;
  readonly status: number;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** The part of the global `fetch` that the scrapers use. */
export type Fetch = (url: string) => Promise<FetchResponse>;

// Rejects on an error status, as well as when the request fails.
export async function fetchOk(
  url: string,
  fetch: Fetch,
): Promise<FetchResponse> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} returned status ${response.status}`);
  }
  return response;
}
