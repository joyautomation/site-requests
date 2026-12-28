/** A storefront's PR previews under the site's own preview host (`pr-N-<brand>.<previewHost>`): same-site with the
 *  site, so the preview bar works there, and scoped to that brand's PR N only. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { previewBody } from '../src/lib/agent.js';
import * as flows from '../src/lib/flows.js';
import { safePreviewUrl } from '../src/lib/flows.js';
import { createRequestApi } from '../src/lib/handlers.js';
import { corsOrigin, createHook } from '../src/lib/hook.js';
import { brandPreviewPattern, canSee, checkOrigins, previewOf, previewPrOf, scopeOf, type Scope } from '../src/lib/scope.js';
import { ADMIN, code, harness, KING, pr, SHA } from './harness.js';

const SITE = 'https://example.com';
const config = { mainOrigin: SITE, previewHost: 'preview.example.com', previewBrands: ['tww'] };
const TWW5 = 'https://pr-5-tww.preview.example.com';
const BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

const req = (method: string, origin: string) => new Request(`${SITE}/admin/api/requests`, { method, headers: { origin } });

describe('scopeOf with previewBrands', () => {
	it("scopes a brand's preview origin to that brand and PR", () => {
		expect(scopeOf(req('GET', TWW5), config)).toEqual({ kind: 'preview', pr: 5, brand: 'tww' });
		expect(scopeOf(req('POST', 'https://pr-123456-tww.preview.example.com'), config)).toEqual({ kind: 'preview', pr: 123456, brand: 'tww' });
	});
	it("keeps the site's own previews brand null", () => {
		expect(scopeOf(req('GET', 'https://pr-5.preview.example.com'), config)).toEqual({ kind: 'preview', pr: 5, brand: null });
	});
	it('gives unlisted brands, look-alikes and other shapes nothing', () => {
		for (const o of [
			'https://pr-5-xyz.preview.example.com',
			'https://pr-5-TWW.preview.example.com',
			'https://pr-05-tww.preview.example.com',
			'https://pr-0-tww.preview.example.com',
			'https://pr-1234567-tww.preview.example.com',
			'https://pr-5-tww.preview.example.com.evil.com',
			'https://pr-5-tww.preview.example.com:8443',
			'https://pr-5-tww.preview.example.com/',
			'http://pr-5-tww.preview.example.com',
			'https://pr-5-twwx.preview.example.com',
			'https://pr-5-tw.preview.example.com',
			'https://pr-5--tww.preview.example.com',
			'https://pr-5-tww-tww.preview.example.com',
			'https://pr-5-tww.x.preview.example.com',
			'https://tww-pr-5.preview.example.com',
			'https://pr-tww-5.preview.example.com',
			'https://pr-5-tww.previewxexample.com',
			'https://x.pr-5-tww.preview.example.com'
		])
			expect([o, scopeOf(req('GET', o), config)]).toEqual([o, { kind: 'other' }]);
	});
	it('has no brand previews without previewBrands', () => {
		const { previewBrands: _, ...plain } = config;
		expect(scopeOf(req('GET', TWW5), plain)).toEqual({ kind: 'other' });
		expect(scopeOf(req('GET', TWW5), { ...plain, previewBrands: [] })).toEqual({ kind: 'other' });
	});
	it('lists several brands, each its own', () => {
		const two = { ...config, previewBrands: ['tww', 'abc2'] };
		expect(scopeOf(req('GET', 'https://pr-9-abc2.preview.example.com'), two)).toEqual({ kind: 'preview', pr: 9, brand: 'abc2' });
		expect(scopeOf(req('GET', TWW5), two)).toEqual({ kind: 'preview', pr: 5, brand: 'tww' });
	});
});

describe('previewOf and previewPrOf', () => {
	it('gives pr and brand for both kinds, and null otherwise', () => {
		expect(previewOf(TWW5, config)).toEqual({ pr: 5, brand: 'tww' });
		expect(previewOf('https://pr-5.preview.example.com', config)).toEqual({ pr: 5, brand: null });
		expect(previewOf(SITE, config)).toBeNull();
		expect(previewOf(TWW5, {})).toBeNull();
	});
	it("previewPrOf stays the site's own: a brand preview is not the site's PR 5", () => {
		expect(previewPrOf(TWW5, 'preview.example.com')).toBeNull();
	});
});

describe('the config is checked at start-up', () => {
	it('refuses brands that could widen or blur the pattern', () => {
		for (const b of ['tw-w', 'TWW', 'a.b', '', '1tww', 'tww|.*', '.*', 'a'.repeat(17), 'tww ', ' tww'])
			expect(() => checkOrigins({ ...config, previewBrands: [b] }), b).toThrow();
		expect(() => brandPreviewPattern('preview.example.com', ['tww|x'])).toThrow();
	});
	it('refuses a previewBrands that is not an array, with a plain message', () => {
		for (const v of ['tww', null, { tww: true }])
			expect(() => checkOrigins({ ...config, previewBrands: v as never })).toThrow(/previewBrands must be an array/);
	});
	it("refuses a storefront preview host that is the site's own previewHost", async () => {
		const h = await harness();
		const auth = { ...h.deps.auth, admin: async () => ADMIN };
		const cfg = { ...config, siteName: 'example.com', storefrontPreviewHosts: { tww: 'preview.example.com' } };
		expect(() => createRequestApi({ store: h.deps.store, auth, config: cfg, isPreview: false })).toThrow(/previewBrands/);
	});
	it('refuses previewBrands without a previewHost', () => {
		expect(() => checkOrigins({ mainOrigin: SITE, previewBrands: ['tww'] })).toThrow();
	});
	it('refuses a bad brand in the API and the hook', async () => {
		const h = await harness();
		const auth = { ...h.deps.auth, admin: async () => ADMIN };
		const bad = { ...config, siteName: 'example.com', previewBrands: ['tw-w'] };
		expect(() => createRequestApi({ store: h.deps.store, auth, config: bad, isPreview: false })).toThrow();
		expect(() => createHook({ ...bad, isPreview: false })).toThrow();
	});
});

describe('canSee for a brand preview', () => {
	const tww5: Scope = { kind: 'preview', pr: 5, brand: 'tww' };
	const site5: Scope = { kind: 'preview', pr: 5, brand: null };
	it('sees only its brand and its PR', () => {
		const cases: [number | null, string | null, boolean][] = [
			[5, 'tww', true],
			[5, null, false],
			[6, 'tww', false],
			[5, 'other', false],
			[null, 'tww', false]
		];
		for (const [pr_number, brand, want] of cases) expect([pr_number, brand, canSee(tww5, { pr_number, brand })]).toEqual([pr_number, brand, want]);
	});
	it("keeps the site's PR 5 preview off the brand's PR 5", () => {
		expect(canSee(site5, { pr_number: 5, brand: 'tww' })).toBe(false);
		expect(canSee(site5, { pr_number: 5, brand: null })).toBe(true);
	});
	it('fails closed on a row that lost its brand (a store bug): it is nobody\'s preview', () => {
		expect(canSee(site5, { pr_number: 5 } as never)).toBe(false);
		expect(canSee(tww5, { pr_number: 5 } as never)).toBe(false);
	});
});

/** The site's request on PR 5, a tww request on PR 5 and a tww request on PR 6, each with a file. */
async function world() {
	const h = await harness({ pr: 5 });
	h.deps.config = { ...h.deps.config, previewBrands: ['tww'] };
	const mk = async (prNumber: number, brand = 'tww') => {
		const { id } = await h.real.createRequest(
			{ title: `${brand} ${prNumber}`, body: 'b', where: null, ui: false, brand },
			{ body: 'b', author: ADMIN, files: [] }
		);
		await h.real.setPreview(id, { pr_number: prNumber, preview_url: `https://pr-${prNumber}-${brand}.preview.example.com` });
		const fileId = await h.real.putFile({ name: 'a.png', type: 'image/png', bytes: BYTES });
		await h.real.appendEvent(id, { kind: 'comment', body: 'see', author: ADMIN, files: [fileId] });
		await h.real.appendEvent(id, { kind: 'preview', body: previewBody(SHA, ''), author: KING, files: [] });
		await h.real.casStatus(id, 'new', { status: 'preview', waiting_on: 'admin' });
		return { id, fileId };
	};
	const t5 = await mk(5);
	const t6 = await mk(6);
	const other5 = await mk(5, 'abc');
	const siteFile = await h.real.putFile({ name: 'b.png', type: 'image/png', bytes: BYTES });
	await h.real.appendEvent(h.id, { kind: 'comment', body: 'see', author: ADMIN, files: [siteFile] });
	h.calls.length = 0;
	return { h, t5, t6, other5, siteFile };
}

describe("a brand preview reaches only its brand's request for its PR", () => {
	it('lists, counts, gets, posts and fetches files for tww PR 5 only', async () => {
		const { h, t5, t6, other5, siteFile } = await world();
		const s = pr(5, 'tww');
		expect((await flows.listRequests(h.deps, s, ADMIN)).map((r) => r.id)).toEqual([t5.id]);
		expect((await flows.listRequests(h.deps, s, ADMIN, { pr: 6 })).map((r) => r.id)).toEqual([t5.id]);
		expect(await flows.waitingCount(h.deps, s, ADMIN)).toBe(1);
		expect((await flows.getRequest(h.deps, s, ADMIN, t5.id)).request.id).toBe(t5.id);
		for (const id of [t6.id, other5.id, h.id]) {
			expect(await code(flows.getRequest(h.deps, s, ADMIN, id))).toBe(404);
			expect(await code(flows.addAdminEvent(h.deps, s, ADMIN, id, { kind: 'comment', text: 'x', files: [] }))).toBe(404);
		}
		expect(await flows.fetchFile(h.deps, s, ADMIN, t5.fileId)).not.toBeNull();
		for (const f of [t6.fileId, other5.fileId, siteFile]) expect(await flows.fetchFile(h.deps, s, ADMIN, f)).toBeNull();
		expect(h.writes()).toEqual([]);
		expect(await code(flows.addAdminEvent(h.deps, s, ADMIN, t5.id, { kind: 'comment', text: 'ok', files: [] }))).toBe(200);
	});
	it("keeps the site's PR 5 preview on the site's request", async () => {
		const { h, t5 } = await world();
		expect((await flows.listRequests(h.deps, pr(5), ADMIN)).map((r) => r.id)).toEqual([h.id]);
		expect(await code(flows.getRequest(h.deps, pr(5), ADMIN, t5.id))).toBe(404);
		expect(await flows.fetchFile(h.deps, pr(5), ADMIN, t5.fileId)).toBeNull();
	});
	it('can never approve or file from a brand preview', async () => {
		const { h, t5 } = await world();
		expect(await code(flows.addAdminEvent(h.deps, pr(5, 'tww'), ADMIN, t5.id, { kind: 'approve', text: '', files: [], preview: '' }))).toBe(403);
		expect(await code(flows.fileRequest(h.deps, pr(5, 'tww'), ADMIN, { text: 'x', title: '', ui: false, files: [] }))).toBe(403);
		expect(h.writes()).toEqual([]);
	});
	it('asks the store for the brand and PR, and filters when the store does not', async () => {
		const w = await world();
		const queries: object[] = [];
		const store = new Proxy(w.h.deps.store, {
			get(target, name: string) {
				const f = (target as unknown as Record<string, (...a: unknown[]) => unknown>)[name];
				if (name !== 'listRequests') return f;
				return (q: { brand?: string | null; pr?: number }) => {
					queries.push(q);
					const { brand: _b, pr: _p, ...rest } = q;
					return f.call(target, rest);
				};
			}
		});
		const deps = { ...w.h.deps, store };
		expect((await flows.listRequests(deps, pr(5, 'tww'), ADMIN, { pr: 6 })).map((r) => r.id)).toEqual([w.t5.id]);
		expect(await flows.waitingCount(deps, pr(5, 'tww'), ADMIN)).toBe(1);
		expect(queries).toMatchObject([{ brand: 'tww', pr: 5 }, { brand: 'tww', pr: 5, waitingOn: 'admin' }]);
	});
});

describe('through the request API, by Origin', () => {
	const apiOf = (h: Awaited<ReturnType<typeof world>>['h'], brands = ['tww']) =>
		createRequestApi({
			store: h.deps.store,
			auth: { ...h.deps.auth, admin: async () => ADMIN },
			config: { ...h.deps.config, previewBrands: brands },
			isPreview: false
		});
	it('gets, posts to and fetches files of its own request only', async () => {
		const { h, t5, t6, other5, siteFile } = await world();
		const api = apiOf(h, ['tww', 'abc']);
		const ev = (id: string, init: RequestInit = {}, origin = TWW5) => ({
			request: new Request(`${SITE}/admin/api/requests/${id}`, { ...init, headers: { ...init.headers, origin } }),
			params: { id }
		});
		const post = (): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'comment', text: 'x' }) });
		expect((await api.get(ev(t5.id))).status).toBe(200);
		for (const id of [t6.id, other5.id, h.id]) {
			expect([id, (await api.get(ev(id))).status]).toEqual([id, 404]);
			expect([id, (await api.event(ev(id, post()))).status]).toEqual([id, 404]);
		}
		expect((await api.fileProxy(ev(t5.fileId))).status).toBe(200);
		for (const f of [t6.fileId, other5.fileId, siteFile]) expect([f, (await api.fileProxy(ev(f))).status]).toEqual([f, 404]);
		expect((await api.event(ev(t5.id, post()))).status).toBe(200);
		// The other brand's PR 5 preview sees its own only.
		expect((await api.get(ev(other5.id, {}, 'https://pr-5-abc.preview.example.com'))).status).toBe(200);
		expect((await api.get(ev(t5.id, {}, 'https://pr-5-abc.preview.example.com'))).status).toBe(404);
	});
	it("a tww preview's list is its own request only", async () => {
		const { h, t5 } = await world();
		const api = apiOf(h);
		const event = (origin: string, q = '') => ({ request: new Request(`${SITE}/admin/api/requests${q}`, { headers: { origin } }), params: {} });
		const ids = async (origin: string, q = '') => ((await (await api.list(event(origin, q))).json()).requests as { id: string }[]).map((r) => r.id);
		expect(await ids(TWW5)).toEqual([t5.id]);
		expect(await ids(TWW5, '?pr=6')).toEqual([t5.id]);
		expect(await ids('https://pr-5.preview.example.com')).toEqual([h.id]);
		expect((await api.list(event('https://pr-5-xyz.preview.example.com'))).status).toBe(403);
	});
});

describe('CORS for a brand preview', () => {
	const hd = (origin: string) => new Headers({ origin });
	it('echoes a listed brand preview origin on the package API only', () => {
		for (const p of ['/admin/api/session', '/admin/api/requests', '/admin/api/requests/x/events', '/admin/api/files/x'])
			expect(corsOrigin(p, hd(TWW5), config)).toBe(TWW5);
		for (const p of ['/admin/requests', '/admin/api/orders', '/admin/sr/handoff']) expect(corsOrigin(p, hd(TWW5), config)).toBeNull();
	});
	it('refuses unlisted brands and look-alikes', () => {
		for (const o of ['https://pr-5-xyz.preview.example.com', 'https://pr-5-tww.preview.example.com.evil.com', 'http://pr-5-tww.preview.example.com'])
			expect(corsOrigin('/admin/api/session', hd(o), config)).toBeNull();
		const { previewBrands: _, ...plain } = config;
		expect(corsOrigin('/admin/api/session', hd(TWW5), plain)).toBeNull();
	});
	it('answers the preflight from the hook', async () => {
		const hook = createHook({ ...config, isPreview: false });
		const r = await hook({
			event: { url: new URL(`${SITE}/admin/api/session`), request: new Request(`${SITE}/admin/api/session`, { method: 'OPTIONS', headers: { origin: TWW5 } }), route: { id: '/admin/api/session' } },
			resolve: () => new Response('route')
		});
		expect([r.status, r.headers.get('access-control-allow-origin'), r.headers.get('access-control-allow-credentials')]).toEqual([204, TWW5, 'true']);
		const zzz = 'https://pr-5-zzz.preview.example.com';
		const no = await hook({
			event: { url: new URL(`${SITE}/admin/api/session`), request: new Request(`${SITE}/admin/api/session`, { method: 'OPTIONS', headers: { origin: zzz } }), route: { id: '/admin/api/session' } },
			resolve: () => new Response('route')
		});
		expect(no.headers.get('access-control-allow-origin')).toBeNull();
	});
});

describe('safePreviewUrl for a brand preview', () => {
	const fc = { ...config, siteName: 'example.com' };
	it("passes a brand's request link only on its own pr-N-<brand> host", () => {
		const tww = 'https://pr-13-tww.preview.example.com/cart';
		const site = 'https://pr-13.preview.example.com/';
		expect(safePreviewUrl(tww, fc, 'tww')).toBe(tww);
		expect(safePreviewUrl(site, fc, 'tww')).toBeNull();
		expect(safePreviewUrl(tww, fc, null)).toBeNull();
		expect(safePreviewUrl('https://pr-13-abc.preview.example.com/', { ...fc, previewBrands: ['tww', 'abc'] }, 'tww')).toBeNull();
		expect(safePreviewUrl(tww, fc, 'other')).toBeNull();
		expect(safePreviewUrl(tww, { ...fc, previewBrands: [] }, 'tww')).toBeNull();
		for (const bad of ['https://pr-13-tww.preview.example.com.evil.com/', 'https://pr-013-tww.preview.example.com/', 'http://pr-13-tww.preview.example.com/', 'https://pr-13-tww.preview.example.com\\@evil.com'])
			expect([bad, safePreviewUrl(bad, fc, 'tww')]).toEqual([bad, null]);
	});
	it("shows the link on the site's list", async () => {
		const { h, t5 } = await world();
		const list = await flows.listRequests(h.deps, { kind: 'main' }, ADMIN);
		expect(list.find((r) => r.id === t5.id)?.preview_url).toBe('https://pr-5-tww.preview.example.com');
	});
});
