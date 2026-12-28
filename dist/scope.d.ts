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
/** https://pr-N.<previewHost> (brand null): only PR N's request of the site itself.
 *  https://pr-N-<brand>.<previewHost>, for a brand in `previewBrands`: only that brand's
 *  request for the brand's own PR N. Either way no approve, no filing. */
 | {
    kind: 'preview';
    pr: number;
    brand: string | null;
}
/** A storefront's server, by its own token (createStorefrontApi): only that brand's
 *  requests; it files them for that brand; no approve, revert or reopen. */
 | {
    kind: 'storefront';
    brand: string;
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
    /** Storefront brands whose PR previews also live under `previewHost`, at
     *  `https://pr-N-<brand>.<previewHost>`: same-site with the site, so the preview bar
     *  works there as on the site's own. Each is `[a-z][a-z0-9]{0,15}`. Needs `previewHost`. */
    previewBrands?: string[];
};
/** The package builds the pattern from a host name, so a site can't write one
 *  that lets look-alikes through. A bad host throws. */
export declare function previewPattern(previewHost: string): RegExp;
/** `https://pr-N-<brand>.<previewHost>` for the listed brands only, or null when none are listed.
 *  A brand has no `-` or `.`, so `pr-5-tww` reads one way only. A bad brand or host throws. */
export declare function brandPreviewPattern(previewHost: string, brands?: readonly string[]): RegExp | null;
/** A bad config fails at start-up, not as a refusal or a 500 on a later call. */
export declare function checkOrigins({ mainOrigin, previewHost, previewBrands }: OriginConfig): void;
/** The PR and brand (null: the site itself) when `origin` is one of the preview origins, else null.
 *  A storefront's page must check that `brand` is its own: the site's `pr-N` host gives brand null. */
export declare function previewOf(origin: string, { previewHost, previewBrands }: Pick<OriginConfig, 'previewHost' | 'previewBrands'>): {
    pr: number;
    brand: string | null;
} | null;
/**
 * For the admin routes. The Origin header decides. Browsers leave it off a
 * same-origin GET or HEAD, but also off another page's no-cors GET (an <img>),
 * so without it `Sec-Fetch-Site`, when sent, must say same-origin or none.
 * A browser too old to send it (Safari before 16.4) lets such an <img> show a file,
 * though not read it. A write without an Origin is nobody's. Token routes (the king's) send no
 * Origin and don't go through this.
 */
export declare function scopeOf(request: Request, config: OriginConfig): Scope;
/** The PR number when `origin` is one of the site's own preview origins, else null. For deciding
 *  where the preview bar shows. A storefront's preview uses previewOf with its brand. */
export declare function previewPrOf(origin: string, previewHost: string): number | null;
/**
 * May this caller read, or post to, this request? A preview sees only requests of its own
 * brand (null: the site itself) and its own PR: a storefront's PR numbers are another
 * repository's, so PR 13 of a storefront is not this site's PR 13, nor another storefront's.
 */
export declare const canSee: (scope: Scope, request: {
    pr_number: number | null;
    brand: string | null;
}) => boolean;
/** Filing happens on the site itself, or on a storefront for its own brand. Send to
 *  production happens on the site itself only. */
export declare const canFile: (scope: Scope) => boolean;
export declare const canApprove: (scope: Scope) => boolean;
