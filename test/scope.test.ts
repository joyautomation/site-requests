import { describe, expect, it } from 'vitest';
import { canApprove, canFile, canSee, previewPattern, previewPrOf, scopeOf } from '../src/lib/scope.js';

const config = { mainOrigin: 'https://example.com', previewHost: 'preview.example.com' };
const req = (method: string, origin: string | null, site?: string) =>
	new Request('https://example.com/x', {
		method,
		headers: { ...(origin === null ? {} : { origin }), ...(site ? { 'sec-fetch-site': site } : {}) }
	});
const post = (o: string | null) => scopeOf(req('POST', o), config);

describe('scopeOf', () => {
	it('is the site itself for its own origin, and for a read with no Origin', () => {
		expect(post('https://example.com')).toEqual({ kind: 'main' });
		for (const m of ['GET', 'HEAD'])
			for (const site of [undefined, 'same-origin', 'none']) expect(scopeOf(req(m, null, site), config)).toEqual({ kind: 'main' });
	});
	it('refuses a write with no Origin', () => {
		for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(scopeOf(req(m, null), config)).toEqual({ kind: 'other' });
	});
	it("gives another page's no-cors read nothing", () => {
		for (const site of ['same-site', 'cross-site']) expect(scopeOf(req('GET', null, site), config)).toEqual({ kind: 'other' });
	});
	it('scopes a preview origin to its own PR', () => {
		expect(post('https://pr-57.preview.example.com')).toEqual({ kind: 'preview', pr: 57, brand: null });
		expect(post('https://pr-1.preview.example.com')).toEqual({ kind: 'preview', pr: 1, brand: null });
	});
	it('gives look-alikes, other hosts and dev origins nothing', () => {
		for (const o of [
			'https://pr-1.preview.example.com.evil.com',
			'https://evilpr-1.preview.example.com',
			'https://pr-01.preview.example.com',
			'https://pr-1e3.preview.example.com',
			'https://pr-0.preview.example.com',
			'https://pr-1234567.preview.example.com',
			'https://pr-1.previewxexample.com',
			'https://pr-1.preview.example.com:8443',
			'http://pr-1.preview.example.com',
			'http://example.com',
			'https://PR-1.preview.example.com',
			'https://pr-1.PREVIEW.example.com',
			'https://pr-1.preview.example.com.',
			'https://pr-1.preview.example.com/',
			'https://x@pr-1.preview.example.com',
			'https://pr-1.evilpreview.example.com',
			'https://pr-1.xn--preview.example.com',
			'https://staging.example.com',
			'http://localhost:5173',
			'http://127.0.0.1:5173',
			'null',
			''
		])
			expect([o, scopeOf(req('GET', o), config)]).toEqual([o, { kind: 'other' }]);
	});
	it('has no preview origins without a preview host', () => {
		expect(scopeOf(req('POST', 'https://pr-1.preview.example.com'), { mainOrigin: 'https://example.com' })).toEqual({ kind: 'other' });
	});
	it('refuses a preview host that could widen the pattern', () => {
		for (const h of ['.*', 'preview.example.com|evil.com', 'https://preview.example.com', 'localhost', ''])
			expect(() => previewPattern(h)).toThrow();
	});
});

describe('what a scope may do', () => {
	const main = { kind: 'main' } as const;
	const pr57 = { kind: 'preview', pr: 57, brand: null } as const;
	const tww = { kind: 'storefront', brand: 'tww' } as const;
	const other = { kind: 'other' } as const;
	const site = (pr_number: number | null) => ({ pr_number, brand: null });
	it('shows a preview its own PR request only', () => {
		expect([57, 58, null].map((pr_number) => canSee(pr57, site(pr_number)))).toEqual([true, false, false]);
		expect(canSee(main, site(null))).toBe(true);
		expect(canSee(other, site(57))).toBe(false);
	});
	it("never shows a preview a storefront's request with the same PR number (another repository's PR)", () => {
		expect(canSee(pr57, { pr_number: 57, brand: 'tww' })).toBe(false);
	});
	it("shows a storefront its own brand's requests only, whatever the PR", () => {
		expect([57, null].map((pr_number) => canSee(tww, { pr_number, brand: 'tww' }))).toEqual([true, true]);
		for (const brand of [null, 'other', 'TWW', ''] as const) expect(canSee(tww, { pr_number: 57, brand })).toBe(false);
		expect(canSee(main, { pr_number: 57, brand: 'tww' })).toBe(true);
	});
	it('files on the site and on a storefront; approves on the site itself only', () => {
		expect([main, pr57, tww, other].map(canFile)).toEqual([true, false, true, false]);
		expect([main, pr57, tww, other].map(canApprove)).toEqual([true, false, false, false]);
	});
});

describe('previewPrOf', () => {
	it('gives the PR of a preview origin and of nothing else', () => {
		expect(previewPrOf('https://pr-57.preview.example.com', 'preview.example.com')).toBe(57);
		for (const o of ['https://example.com', 'https://pr-57.preview.example.com.evil.com'])
			expect(previewPrOf(o, 'preview.example.com')).toBeNull();
	});
});
