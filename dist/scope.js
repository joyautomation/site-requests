/**
 * Where a call comes from, and so what it may do. A preview runs the PR's own
 * code, so a preview origin sees and acts only on its own PR's request and can
 * never approve or file. Every flow takes a Scope: there is no default.
 */
const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
/** The package builds the pattern from a host name, so a site can't write one
 *  that lets look-alikes through. A bad host throws. */
export function previewPattern(previewHost) {
    if (!HOST.test(previewHost))
        throw new Error(`previewHost must be a plain lowercase host name, got "${previewHost}"`);
    return new RegExp(`^https://pr-([1-9]\\d{0,5})\\.${previewHost.replaceAll('.', '\\.')}$`);
}
/** `origin` is the request's Origin header. Browsers leave it off a same-origin
 *  GET or HEAD, so those count as the site itself; a write without one does not. */
export function scopeOf(method, origin, config) {
    if (origin === null)
        return method === 'GET' || method === 'HEAD' ? { kind: 'main' } : { kind: 'other' };
    if (origin === config.mainOrigin)
        return { kind: 'main' };
    const m = config.previewHost ? previewPattern(config.previewHost).exec(origin) : null;
    return m ? { kind: 'preview', pr: Number(m[1]) } : { kind: 'other' };
}
/** May this origin read, or post to, this request? */
export const canSee = (scope, request) => scope.kind === 'main' || (scope.kind === 'preview' && request.pr_number === scope.pr);
/** Filing a request and Send to production happen on the site itself only. */
export const canFile = (scope) => scope.kind === 'main';
export const canApprove = (scope) => scope.kind === 'main';
