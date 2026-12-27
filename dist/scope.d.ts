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
/** A bad config fails at start-up, not as a refusal or a 500 on a later call. */
export declare function checkOrigins({ mainOrigin, previewHost }: OriginConfig): void;
/**
 * For the admin routes. The Origin header decides. Browsers leave it off a
 * same-origin GET or HEAD, but also off another page's no-cors GET (an <img>),
 * so without it `Sec-Fetch-Site`, when sent, must say same-origin or none.
 * A browser too old to send it (Safari before 16.4) lets such an <img> show a file,
 * though not read it. A write without an Origin is nobody's. Token routes (the king's) send no
 * Origin and don't go through this.
 */
export declare function scopeOf(request: Request, config: OriginConfig): Scope;
/** The PR number when `origin` is one of the preview origins, else null. For deciding where the preview bar shows. */
export declare function previewPrOf(origin: string, previewHost: string): number | null;
/** May this origin read, or post to, this request? */
export declare const canSee: (scope: Scope, request: {
    pr_number: number | null;
}) => boolean;
/** Filing a request and Send to production happen on the site itself only. */
export declare const canFile: (scope: Scope) => boolean;
export declare const canApprove: (scope: Scope) => boolean;
