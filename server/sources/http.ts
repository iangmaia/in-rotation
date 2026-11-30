import packageJson from '../../package.json' with { type: 'json' };

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export const USER_AGENT = `sleeve-notes/${packageJson.version}`;
const TIMEOUT_MS = 15_000;

/** A source request that failed. `status` is set when the server answered. */
export class SourceError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'SourceError';
  }
}

async function request(fetch: Fetcher, url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('user-agent')) headers.set('user-agent', USER_AGENT);
  let response: Response;
  try {
    response = await fetch(url, { ...init, headers, signal: init.signal ?? AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new SourceError(error instanceof Error && error.name === 'TimeoutError' ? 'timed out' : error instanceof Error ? error.message : String(error));
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new SourceError(String(response.status), response.status);
  }
  return response;
}

export async function getText(fetch: Fetcher, url: string, init?: RequestInit): Promise<string> {
  return (await request(fetch, url, init)).text();
}

export async function getJson<T>(fetch: Fetcher, url: string, init?: RequestInit): Promise<T> {
  const text = await getText(fetch, url, init);
  try { return JSON.parse(text) as T; } catch { throw new SourceError('invalid JSON'); }
}

/** Runs `fn` over `items` with at most `limit` in flight. Results keep the input order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try { results[index] = { status: 'fulfilled', value: await fn(items[index]) }; }
      catch (reason) { results[index] = { status: 'rejected', reason }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
}

/** "name: 404" or "name: timed out", for a source's error list. */
export function describeFailure(name: string, reason: unknown): string {
  return `${name}: ${reason instanceof Error ? reason.message : String(reason)}`;
}
