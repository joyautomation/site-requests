/**
 * Where a call comes from, and so what it may do. A preview runs the PR's own
 * code, so a preview origin sees and acts only on its own PR's request and can
 * never approve or file. Every flow takes a Scope: there is no default.
 */

export type Scope =
	/** The site itself: everything its signed-in admin may do. */
	| { kind: 'main' }
	/** https://pr-N.<previewHost> (brand null): only PR N's request of the site itself.
	 *  https://pr-N-<brand>.<previewHost>, for a brand in `previewBrands`: only that brand's
	 *  request for the brand's own PR N. Either way no approve, no filing. */
	| { kind: 'preview'; pr: number; brand: string | null }
	/** A storefront's server, by its own token (createStorefrontApi): only that brand's
	 *  requests; it files them for that brand; no approve, revert or reopen. */
	| { kind: 'storefront'; brand: string }
	/** Anything else: nothing. */
	| { kind: 'other' };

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

const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** The package builds the pattern from a host name, so a site can't write one
 *  that lets look-alikes through. A bad host throws. */
export function previewPattern(previewHost: string): RegExp {
	if (!HOST.test(previewHost)) throw new Error(`previewHost must be a plain lowercase host name, got "${previewHost}"`);
	return new RegExp(`^https://pr-([1-9]\\d{0,5})\\.${previewHost.replaceAll('.', '\\.')}$`);
}

/** Stricter than a storefront token's brand (handlers.ts TOKEN_BRAND): no `-`, so a preview host parses one way. */
const PREVIEW_BRAND = /^[a-z][a-z0-9]{0,15}$/;

/** `https://pr-N-<brand>.<previewHost>` for the listed brands only, or null when none are listed.
 *  A brand has no `-` or `.`, so `pr-5-tww` reads one way only. A bad brand or host throws. */
export function brandPreviewPattern(previewHost: string, brands: readonly string[] = []): RegExp | null {
	if (!Array.isArray(brands)) throw new Error('previewBrands must be an array of brand names');
	for (const b of brands)
		if (typeof b !== 'string' || !PREVIEW_BRAND.test(b)) throw new Error(`previewBrands must be like "tww" ([a-z][a-z0-9]{0,15}), got "${b}"`);
	previewPattern(previewHost);
	if (brands.length === 0) return null;
	return new RegExp(`^https://pr-([1-9]\\d{0,5})-(${brands.join('|')})\\.${previewHost.replaceAll('.', '\\.')}$`);
}

/** A bad config fails at start-up, not as a refusal or a 500 on a later call. */
export function checkOrigins({ mainOrigin, previewHost, previewBrands }: OriginConfig): void {
	if (!URL.canParse(mainOrigin) || new URL(mainOrigin).origin !== mainOrigin)
		throw new Error(`mainOrigin must be a bare origin such as https://example.com, got "${mainOrigin}"`);
	if (previewBrands?.length && !previewHost) throw new Error('previewBrands needs previewHost');
	if (previewHost) brandPreviewPattern(previewHost, previewBrands);
}

/** The PR and brand (null: the site itself) when `origin` is one of the preview origins, else null.
 *  A storefront's page must check that `brand` is its own: the site's `pr-N` host gives brand null. */
export function previewOf(
	origin: string,
	{ previewHost, previewBrands }: Pick<OriginConfig, 'previewHost' | 'previewBrands'>
): { pr: number; brand: string | null } | null {
	if (!previewHost) return null;
	const site = previewPattern(previewHost).exec(origin);
	if (site) return { pr: Number(site[1]), brand: null };
	const m = brandPreviewPattern(previewHost, previewBrands)?.exec(origin);
	return m ? { pr: Number(m[1]), brand: m[2] } : null;
}

/**
 * For the admin routes. The Origin header decides. Browsers leave it off a
 * same-origin GET or HEAD, but also off another page's no-cors GET (an <img>),
 * so without it `Sec-Fetch-Site`, when sent, must say same-origin or none.
 * A browser too old to send it (Safari before 16.4) lets such an <img> show a file,
 * though not read it. A write without an Origin is nobody's. Token routes (the king's) send no
 * Origin and don't go through this.
 */
export function scopeOf(request: Request, config: OriginConfig): Scope {
	const origin = request.headers.get('origin');
	if (origin === null) {
		const site = request.headers.get('sec-fetch-site');
		const read = request.method === 'GET' || request.method === 'HEAD';
		return read && (site === null || site === 'same-origin' || site === 'none') ? { kind: 'main' } : { kind: 'other' };
	}
	if (origin === config.mainOrigin) return { kind: 'main' };
	const p = previewOf(origin, config);
	return p ? { kind: 'preview', ...p } : { kind: 'other' };
}

/** The PR number when `origin` is one of the site's own preview origins, else null. For deciding
 *  where the preview bar shows. A storefront's preview uses previewOf with its brand. */
export function previewPrOf(origin: string, previewHost: string): number | null {
	const m = previewPattern(previewHost).exec(origin);
	return m ? Number(m[1]) : null;
}

/**
 * May this caller read, or post to, this request? A preview sees only requests of its own
 * brand (null: the site itself) and its own PR: a storefront's PR numbers are another
 * repository's, so PR 13 of a storefront is not this site's PR 13, nor another storefront's.
 */
export const canSee = (scope: Scope, request: { pr_number: number | null; brand: string | null }): boolean =>
	scope.kind === 'main' ||
	(scope.kind === 'preview' && request.brand === scope.brand && request.pr_number === scope.pr) ||
	(scope.kind === 'storefront' && request.brand === scope.brand);

/** Filing happens on the site itself, or on a storefront for its own brand. Send to
 *  production happens on the site itself only. */
export const canFile = (scope: Scope): boolean => scope.kind === 'main' || scope.kind === 'storefront';
export const canApprove = (scope: Scope): boolean => scope.kind === 'main';
