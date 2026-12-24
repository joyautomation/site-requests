/**
 * The server hook: headers and limits. It decides nothing about who may do
 * what; the handlers work that out themselves (handlers.ts).
 *
 * It has the shape of a SvelteKit `Handle` without importing SvelteKit; put it
 * first in the site's `sequence`.
 */
import { isAdminPath, isPackageApi, isRequestsApi, routeIdPath, routePath } from './paths.js';
import { checkOrigins, previewPattern } from './scope.js';
export const MAX_OTHER_BODY = 1024 * 1024;
export const PREVIEW_ROBOTS_TAG = 'noindex, nofollow';
/**
 * Whether to refuse a body before it is read: a declared length over `max` (or
 * one that is not a number), or a body with no length at all (chunked). A
 * request with neither header has no body and passes.
 */
export function bodyTooLarge(method, pathname, headers, max = MAX_OTHER_BODY) {
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS')
        return false;
    if (isRequestsApi(pathname))
        return false;
    const raw = headers.get('content-length');
    if (raw === null)
        return headers.has('transfer-encoding');
    const n = Number(raw.trim());
    return raw.trim() === '' || !Number.isInteger(n) || n < 0 || n > max;
}
/** A CSP already there (the file proxy's sandbox) stays: the browser enforces both. */
export function addNoFrame(headers) {
    headers.append('content-security-policy', "frame-ancestors 'none'");
    headers.set('x-frame-options', 'DENY');
}
/** The preview origin to answer with CORS, or null. */
export function corsOrigin(pathname, headers, config) {
    const origin = headers.get('origin');
    if (!origin || origin === config.mainOrigin || !config.previewHost || !isPackageApi(pathname))
        return null;
    return previewPattern(config.previewHost).test(origin) ? origin : null;
}
export const corsHeaders = (origin) => ({
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET, POST',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '600',
    vary: 'Origin'
});
const plain = (status, text) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
/** Sets headers, copying the response first when they can't be changed (one passed through from fetch()). */
function withHeaders(response, change) {
    try {
        change(response.headers);
        return response;
    }
    catch {
        const copy = new Response(response.body, response);
        change(copy.headers);
        return copy;
    }
}
/** SvelteKit's redirect() is thrown, not returned. */
const isRedirect = (e) => typeof e === 'object' && e !== null && 'location' in e && 'status' in e && Number(e.status) >= 300 && Number(e.status) < 400;
export function createHook(config) {
    checkOrigins(config);
    return async ({ event, resolve }) => {
        const { pathname } = event.url;
        const { method, headers } = event.request;
        // The path and the route SvelteKit matched are both asked: either one saying
        // "admin" is enough to shut or shield it, and CORS needs both to agree.
        const routed = event.route?.id ? routeIdPath(event.route.id) : null;
        const admin = isAdminPath(pathname) || (routed !== null && isAdminPath(routed));
        const ours = routed === null || isPackageApi(routed);
        const origin = config.isPreview || !ours ? null : corsOrigin(pathname, headers, config);
        const answer = async () => {
            // A preview runs the PR's own code, so nobody signs in on one.
            if (config.isPreview && admin)
                return plain(404, 'Not found');
            const large = config.allowLargeBody?.(routePath(pathname));
            const max = config.maxOtherBody ?? MAX_OTHER_BODY;
            if (!large && bodyTooLarge(method, pathname, headers, max))
                return plain(413, `Request bodies here are limited to ${max / 1048576} MB.`);
            if (origin && method === 'OPTIONS')
                return new Response(null, { status: 204 });
            return resolve(event);
        };
        let response;
        try {
            response = await answer();
        }
        catch (e) {
            if (!config.isPreview || !isRedirect(e))
                throw e;
            response = new Response(null, { status: e.status, headers: { location: e.location } });
        }
        return withHeaders(response, (h) => {
            if (config.isPreview)
                h.set('x-robots-tag', PREVIEW_ROBOTS_TAG);
            // A preview is same-site, so it could otherwise frame the approve page and collect the clicks.
            if (admin)
                addNoFrame(h);
            if (origin)
                for (const [k, v] of Object.entries(corsHeaders(origin)))
                    h.set(k, v);
        });
    };
}
