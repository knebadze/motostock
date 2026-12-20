import "server-only";
import { cookies, headers as requestHeaders } from "next/headers";
import { apiClient, ApiRequestError } from "../client";
import { forwardedForHeader, getServerApiBaseUrl } from "../internal";

// Shared plumbing for every server-side (SSR) data getter in this folder.

// Backend cookie names — backend/src/lib/jwt.ts's AUTH_COOKIE_NAME and
// guest-identity.middleware.ts's GUEST_ID_COOKIE_NAME.
export const SESSION_COOKIE_NAME = "motostock_token";
const GUEST_ID_COOKIE_NAME = "motostock_guest_id";

async function authHeaders() {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore.toString();
  return {
    headers: cookieHeader ? { Cookie: cookieHeader } : undefined,
    hasSession: cookieStore.has(SESSION_COOKIE_NAME),
    hasGuestId: cookieStore.has(GUEST_ID_COOKIE_NAME),
  };
}

// Every getXFromServer() in this folder is the same shape: forward the request
// cookie, GET a path, pull one field (or the whole body) out of the
// response, and fall back to a safe empty value on either "not logged in"
// or a request failure — a server component must never throw just because
// a fetch to the API failed. `requireAuth: true` bails out before the
// request entirely when there's no session or guest-id cookie — owner-scoped
// data (account, admin, and the guest-capable cart/wishlist/compare) can't
// exist for such a visitor, so asking would only cost a round trip. Checking
// for those two cookies specifically, not "any cookie": an anonymous
// visitor nearly always carries some (locale, cookie consent), which used to
// send every such request anyway. `requireSession: true` is stricter — for
// endpoints only a logged-in user can answer (e.g. /users/me), where a guest
// id alone is still a guaranteed 401. Omitted (or false) means
// the endpoint is public and should still be attempted without a session
// (see the many per-function comments in the domain files explaining *why* a given
// endpoint needs to stay public — that reasoning lives at each call site,
// not here, since it differs per endpoint).
export async function fetchFromServer<TResponse, TResult>(
  path: string,
  options: {
    params?: Record<string, unknown>;
    fallback: TResult;
    extract: (data: TResponse) => TResult;
    requireAuth?: boolean;
    requireSession?: boolean;
    // For a public page that 404s when this returns its fallback (a
    // product/listing/vacancy detail): when the backend is unreachable or
    // answers 5xx, throw BackendUnavailableError instead, so the page
    // fails with a 5xx (temporary — crawlers retry, keep the URL indexed)
    // rather than a 404 (crawlers drop it). A real 404 still falls back.
    throwIfUnavailable?: boolean;
  },
): Promise<TResult> {
  const auth = await authHeaders();
  if (options.requireSession && !auth.hasSession) return options.fallback;
  if (options.requireAuth && !auth.hasSession && !auth.hasGuestId) return options.fallback;
  const headers = {
    ...auth.headers,
    ...forwardedForHeader((await requestHeaders()).get("x-forwarded-for")),
  };

  try {
    const { data } = await apiClient.get<TResponse>(path, {
      baseURL: getServerApiBaseUrl(),
      headers,
      params: options.params,
    });
    return options.extract(data);
  } catch (error) {
    // Server components must never throw just because the backend call
    // failed, but silently returning the fallback with zero trace makes a
    // real outage (backend down, DB pool exhausted, timeout) indistinguishable
    // from an ordinary, expected condition — every one of those previously
    // showed up as nothing at all in either the browser console/network tabs
    // (this runs server-side, during SSR) or this terminal. Logged here, not
    // in the axios interceptor, so it carries the actual request path.
    //
    // Only a missing status (the request never got an HTTP response at all —
    // connection refused, timeout, DNS) or a 5xx counts as worth surfacing.
    // Every 4xx is an ordinary application response — a `requireAuth`
    // caller whose session cookie expired (backend correctly 401s) — or a
    // deliberate "not found" (e.g. getVacancyBySlugFromServer) —
    // logging those would fire on nearly every request and both drown out
    // the real signal and trip Next.js dev overlay's console.error capture.
    const status = error instanceof ApiRequestError ? error.status : undefined;
    if (status === undefined || status >= 500) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[fetchFromServer] GET ${path} failed${status ? ` (${status})` : ""}: ${message}`);
      if (options.throwIfUnavailable) throw new BackendUnavailableError(path);
    }
    return options.fallback;
  }
}

// For the handful of endpoints that are genuinely public with no auth-
// dependent response at all (categories, company-info, faq/public, terms,
// privacy-policy — each confirmed at its own backend route: registered
// before that module's `requireAuth` gate, same response for every caller)
// AND rarely change (admin-edited, not customer actions), so they're worth
// caching across requests, not just within one (see fetchFromServer's own
// per-request-only `cache()` wrapping above). Deliberately does NOT call
// authHeaders()/cookies() — content.ts wraps its callers in unstable_cache,
// and Next.js disallows calling cookies() inside a function cached that way;
// these endpoints never needed the cookie forwarded anyway (unlike
// fetchFromServer's callers, which include admin-only ones sharing this same
// helper's shape).
export async function fetchPublicCacheable<TResponse, TResult>(
  path: string,
  options: { fallback: TResult; extract: (data: TResponse) => TResult },
): Promise<TResult> {
  try {
    // No visitor IP to forward here — this runs inside unstable_cache
    // (shared across visitors, and headers() is disallowed there), so these
    // few calls come from the frontend container itself; at most one per
    // endpoint per PUBLIC_STATIC_CACHE_SECONDS, nowhere near the limit.
    const { data } = await apiClient.get<TResponse>(path, { baseURL: getServerApiBaseUrl() });
    return options.extract(data);
  } catch (error) {
    const status = error instanceof ApiRequestError ? error.status : undefined;
    if (status === undefined || status >= 500) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[fetchPublicCacheable] GET ${path} failed${status ? ` (${status})` : ""}: ${message}`);
    }
    // Thrown, not returned: every caller runs inside unstable_cache, which
    // stores whatever the function returns for PUBLIC_STATIC_CACHE_SECONDS.
    // Returning the fallback cached it — one backend blip and e.g. an empty
    // category list was served for 5 minutes, 404ing every category and
    // product page (and emptying the menu) long after the backend was back.
    // A throw is never cached (and on a stale entry's refresh, Next keeps
    // serving the last good value); withPublicFallback turns it back into
    // the fallback outside the cache, for this request only.
    throw new PublicFetchFailedError(path, options.fallback);
  }
}

// The backend couldn't answer (down / 5xx). Thrown from a page's render it
// ends up in [locale]/error.tsx with a 500 status — the honest answer for a
// temporary outage, unlike a 404 that tells crawlers the page is gone.
export class BackendUnavailableError extends Error {
  constructor(path: string) {
    super(`Backend unavailable: ${path}`);
    this.name = "BackendUnavailableError";
  }
}

class PublicFetchFailedError<TResult> extends Error {
  constructor(
    path: string,
    readonly fallback: TResult,
  ) {
    super(`Public fetch failed: ${path}`);
    this.name = "PublicFetchFailedError";
  }
}

// Wraps an unstable_cache'd fetchPublicCacheable caller: a failed fetch
// yields its fallback for the current request, without having been cached.
export function withPublicFallback<TResult>(cached: () => Promise<TResult>): () => Promise<TResult> {
  return async () => {
    try {
      return await cached();
    } catch (error) {
      if (error instanceof PublicFetchFailedError) return error.fallback as TResult;
      throw error;
    }
  };
}

// 5 minutes — admin-edited content (a category rename, a new FAQ entry, a
// terms update) takes up to this long to show on the storefront instead of
// instantly; there's no Next.js Route Handler in this admin's save path to
// hook an on-demand revalidateTag() into (admin forms write straight to the
// Express backend, not through Next.js), so a short TTL is the safe,
// low-complexity middle ground the alternative (no cross-request caching at
// all) was costing a real backend round-trip for on every single page load.
export const PUBLIC_STATIC_CACHE_SECONDS = 300;

export type AdminListPage<T> = { items: T[]; total: number; page: number; pageSize: number };

export const ADMIN_LIST_INITIAL_PAGE_SIZE = 20;
export const EMPTY_ADMIN_LIST_PAGE = { items: [], total: 0, page: 1, pageSize: ADMIN_LIST_INITIAL_PAGE_SIZE };

// Strict counterpart of withPublicFallback, for a page whose 404 decision
// depends on this data (e.g. "is there a category with this slug?"): when
// the fetch failed and nothing good is cached, throw BackendUnavailableError
// (→ 5xx) instead of handing back an empty fallback that would 404.
export function withUnavailableError<TResult>(cached: () => Promise<TResult>): () => Promise<TResult> {
  return async () => {
    try {
      return await cached();
    } catch (error) {
      if (error instanceof PublicFetchFailedError) throw new BackendUnavailableError(error.message);
      throw error;
    }
  };
}
