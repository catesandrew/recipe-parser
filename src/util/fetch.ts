/** The part of the global `fetch` that the scrapers use. */
export type Fetch = (url: string) => Promise<Response>;

// Rejects on an error status, as well as when the request fails.
export async function fetchOk(url: string, fetch: Fetch): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} returned status ${response.status}`);
  }
  return response;
}
