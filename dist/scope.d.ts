/**
 * Where a call comes from, and so what it may do. A preview runs the PR's own
 * code, so a preview origin sees and acts only on its own PR's request and can
 * never approve or file. Every flow takes a Scope: there is no default.
 */
export type Scope = 
/** The site itself: everything its signed-in admin may do. */
{
    kind: 'main';
}
/** https://pr-N.<previewHost>: only PR N's request; no approve, no filing. */
 | {
    kind: 'preview';
    pr: number;
}
/** Anything else: nothing. */
 | {
    kind: 'other';
};
export type OriginConfig = {
    /** The site's own origin, e.g. `https://example.com` (SvelteKit's ORIGIN). */
    mainOrigin: string;
    /** The host previews live under, e.g. `preview.example.com` for
     *  `https://pr-N.preview.example.com`. Unset: no preview origins at all. */
    previewHost?: string;
};
/** The package builds the pattern from a host name, so a site can't write one
 *  that lets look-alikes through. A bad host throws. */
export declare function previewPattern(previewHost: string): RegExp;
/** `origin` is the request's Origin header. Browsers leave it off a same-origin
 *  GET or HEAD, so those count as the site itself; a write without one does not. */
export declare function scopeOf(method: string, origin: string | null, config: OriginConfig): Scope;
/** May this origin read, or post to, this request? */
export declare const canSee: (scope: Scope, request: {
    pr_number: number | null;
}) => boolean;
/** Filing a request and Send to production happen on the site itself only. */
export declare const canFile: (scope: Scope) => boolean;
export declare const canApprove: (scope: Scope) => boolean;
