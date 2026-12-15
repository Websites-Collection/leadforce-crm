/**
 * Request guards for state-changing API calls.
 *
 * - Cross-origin browser requests are rejected (CSRF): browsers always send `Origin` on
 *   cross-origin POSTs, and non-browser callers (scrapers, curl) send none.
 * - A request body must be declared as `application/json`, so a cross-site `<form>` or
 *   `text/plain` fetch cannot smuggle JSON into the handlers.
 */

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface MutationRequestInfo {
  method: string;
  /** Value of the `Origin` header, if any. */
  origin: string | null;
  /** Host (with port) the request was addressed to. */
  host: string;
  /** Value of the `Content-Type` header, if any. */
  contentType: string | null;
  /** Whether the request carries a body. */
  hasBody: boolean;
}

export interface GuardRejection {
  status: 403 | 415;
  body: { error: string };
}

export function checkMutationRequest(info: MutationRequestInfo): GuardRejection | null {
  if (!MUTATING_METHODS.has(info.method.toUpperCase())) return null;

  if (info.origin !== null) {
    let originHost: string | null = null;
    try {
      originHost = new URL(info.origin).host;
    } catch {
      originHost = null; // e.g. the opaque "null" origin
    }
    if (!originHost || originHost.toLowerCase() !== info.host.toLowerCase()) {
      return { status: 403, body: { error: 'Cross-origin requests are not allowed.' } };
    }
  }

  if (info.hasBody) {
    const mediaType = (info.contentType ?? '').split(';')[0].trim().toLowerCase();
    if (mediaType !== 'application/json') {
      return { status: 415, body: { error: 'Content-Type must be application/json.' } };
    }
  }

  return null;
}
