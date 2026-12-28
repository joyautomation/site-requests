/** A storefront's server calls with its own token: storefront scope, brand from the token, no approve. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { previewBody } from '../src/lib/agent.js';
import * as flows from '../src/lib/flows.js';
import { safePreviewUrl } from '../src/lib/flows.js';
import { createRequestApi, createStorefrontApi } from '../src/lib/handlers.js';
import type { Scope } from '../src/lib/scope.js';
import type { AuthedUser } from '../src/lib/store.js';
import { ADMIN, code, harness, KING, MAIN, pr, SHA } from './harness.js';

const SITE = 'https://example.com';
const TWW: Scope = { kind: 'storefront', brand: 'tww' };
const OTHER: Scope = { kind: 'storefront', brand: 'other' };
const BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

/** The harness's site request (brand null, PR 57) plus a tww request that also says PR 57, with a file and a preview. */
async function world() {
	const h = await harness();
	const { id: tww } = await h.real.createRequest(
		{ title: 'tww', body: 'b', where: null, ui: false, brand: 'tww' },
		{ body: 'b', author: ADMIN, files: [] }
	);
	await h.real.setPreview(tww, { pr_number: 57, preview_url: 'https://pr-57.preview.example.com' });
	const fileId = await h.real.putFile({ name: 'a.png', type: 'image/png', bytes: BYTES });
	await h.real.appendEvent(tww, { kind: 'comment', body: 'see', author: ADMIN, files: [fileId] });
	const preview = (await h.real.appendEvent(tww, { kind: 'preview', body: previewBody(SHA, ''), author: KING, files: [] })).id;
	await h.real.casStatus(tww, 'new', { status: 'preview', waiting_on: 'admin' });
	h.calls.length = 0;
	return { h, tww, fileId, preview };
}

describe('storefront scope in the flows', () => {
	it("lists only its brand's requests, whatever pr asks", async () => {
		const { h, tww } = await world();
		const ids = async (scope: Scope, q = {}) => (await flows.listRequests(h.deps, scope, ADMIN, q)).map((r) => r.id);
		expect(await ids(TWW)).toEqual([tww]);
		expect(await ids(TWW, { pr: 57 })).toEqual([tww]);
		expect(await ids(OTHER)).toEqual([]);
		expect((await ids(MAIN)).sort()).toEqual([h.id, tww].sort());
	});
	it("gives another brand's request, the site's own and a missing one the same 404", async () => {
		const { h, tww } = await world();
		expect(await code(flows.getRequest(h.deps, TWW, ADMIN, tww))).toBe(200);
		for (const id of [h.id, 'missing']) expect(await code(flows.getRequest(h.deps, TWW, ADMIN, id))).toBe(404);
		expect(await code(flows.getRequest(h.deps, OTHER, ADMIN, tww))).toBe(404);
	});
	it("files for the token's brand, never the site's", async () => {
		const { h } = await world();
		const { id } = await flows.fileRequest(h.deps, TWW, ADMIN, { text: 'Bigger font', files: [] });
		expect((await h.real.getRequest(id))!.request.brand).toBe('tww');
		expect(await code(flows.getRequest(h.deps, OTHER, ADMIN, id))).toBe(404);
		expect(await code(flows.getRequest(h.deps, pr(57), ADMIN, id))).toBe(404);
	});
	it('can never approve, revert or reopen, and writes nothing trying', async () => {
		const { h, tww, preview } = await world();
		for (const kind of ['approve', 'revert', 'reopen']) {
			const r = flows.addAdminEvent(h.deps, TWW, ADMIN, tww, { kind: kind as never, text: '', files: [], preview });
			expect([kind, await code(r)]).toEqual([kind, 403]);
		}
		expect(h.writes()).toEqual([]);
		expect((await h.real.getRequest(tww))!.request.status).toBe('preview');
	});
	it('comments, asks for more and drops on its own brand only', async () => {
		const { h, tww } = await world();
		const act = (scope: Scope, id: string, kind: 'comment' | 'more' | 'drop') =>
			code(flows.addAdminEvent(h.deps, scope, ADMIN, id, { kind, text: 'x', files: [] }));
		expect(await act(OTHER, tww, 'comment')).toBe(404);
		expect(await act(TWW, h.id, 'comment')).toBe(404);
		expect(h.writes()).toEqual([]);
		expect(await act(TWW, tww, 'comment')).toBe(200);
		expect(await act(TWW, tww, 'more')).toBe(200);
		expect(await act(TWW, tww, 'drop')).toBe(200);
	});
	it("serves its brand's files only", async () => {
		const { h, fileId } = await world();
		expect((await flows.fetchFile(h.deps, TWW, ADMIN, fileId))?.status).toBe(200);
		expect(await flows.fetchFile(h.deps, OTHER, ADMIN, fileId)).toBeNull();
	});
	it("counts its brand's waiting requests only", async () => {
		const { h } = await world();
		expect(await flows.waitingCount(h.deps, TWW, ADMIN)).toBe(1);
		expect(await flows.waitingCount(h.deps, OTHER, ADMIN)).toBe(0);
		expect(await flows.waitingCount(h.deps, MAIN, ADMIN)).toBe(2);
	});
	it('gives no email, and only a first name', async () => {
		const { h, tww } = await world();
		const user = { ...ADMIN, name: 'James Joy' };
		await flows.addAdminEvent(h.deps, TWW, user, tww, { kind: 'comment', text: 'x', files: [] });
		const all = JSON.stringify([await flows.listRequests(h.deps, TWW, user), await flows.getRequest(h.deps, TWW, user, tww)]);
		expect(all).not.toContain('@');
		expect(all).not.toContain('Joy');
		h.fail.rejected = 'james@x.com is no longer an admin';
		await expect(flows.addAdminEvent(h.deps, TWW, user, tww, { kind: 'comment', text: 'x', files: [] })).rejects.toMatchObject({
			status: 403,
			message: 'You are not allowed to do that.'
		});
	});
	it('refuses the king', async () => {
		const { h, tww } = await world();
		expect(await code(flows.listRequests(h.deps, TWW, KING))).toBe(403);
		expect(await code(flows.addAdminEvent(h.deps, TWW, KING, tww, { kind: 'comment', text: 'x', files: [] }))).toBe(403);
	});
});

describe("a preview never reaches a storefront's request with its PR number", () => {
	it('on list, get, events, files and the count', async () => {
		const { h, tww, fileId } = await world();
		expect((await flows.listRequests(h.deps, pr(57), ADMIN)).map((r) => r.id)).toEqual([h.id]);
		expect(await code(flows.getRequest(h.deps, pr(57), ADMIN, tww))).toBe(404);
		expect(await code(flows.addAdminEvent(h.deps, pr(57), ADMIN, tww, { kind: 'comment', text: 'x', files: [] }))).toBe(404);
		expect(await flows.fetchFile(h.deps, pr(57), ADMIN, fileId)).toBeNull();
		expect(await flows.waitingCount(h.deps, pr(57), ADMIN)).toBe(1);
		expect(h.writes()).toEqual([]);
	});
});

describe('createStorefrontApi', () => {
	async function api(o: { brand?: string | null; user?: AuthedUser | null; isPreview?: boolean; maxBody?: number } = {}) {
		const w = await world();
		const admin = vi.fn(async () => (o.user === undefined ? ADMIN : o.user));
		const brandOf = vi.fn(async () => (o.brand === undefined ? 'tww' : o.brand));
		const handlers = createStorefrontApi({
			store: w.h.deps.store,
			auth: { ...w.h.deps.auth, admin },
			config: w.h.deps.config,
			isPreview: o.isPreview ?? false,
			maxBody: o.maxBody,
			brandOf
		});
		const call = (name: keyof typeof handlers, init: RequestInit = {}, id = w.tww, query = '') =>
			handlers[name]({ request: new Request(`${SITE}/api/x${query}`, init), params: { id } });
		return { ...w, call, admin, brandOf };
	}
	const json = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
		method: 'POST',
		headers: { 'content-type': 'application/json', ...headers },
		body: JSON.stringify(body)
	});
	const EVERY = [['session'], ['list'], ['file', json({ text: 'x' })], ['get'], ['event', json({ kind: 'comment', text: 'x' })], ['fileProxy']] as const;

	it('answers 401 for a refused token on every handler, before auth or the store', async () => {
		for (const brand of [null, '', 'TWW', 'a b', '*', 'x'.repeat(41)]) {
			const { call, admin, h } = await api({ brand });
			for (const [name, init] of EVERY) expect([brand, name, (await call(name, init)).status]).toEqual([brand, name, 401]);
			expect(admin).not.toHaveBeenCalled();
			expect(h.calls).toEqual([]);
		}
	});
	it('answers 401 with no admin, and 403 for the king, before the store', async () => {
		for (const [user, status] of [[null, 401], [KING, 403]] as const) {
			const { call, h } = await api({ user });
			for (const [name, init] of EVERY) expect([name, (await call(name, init)).status]).toEqual([name, status]);
			expect(h.calls).toEqual([]);
		}
	});
	it('answers 404 on a preview deployment, before the token is looked at', async () => {
		const { call, brandOf, admin, h } = await api({ isPreview: true });
		for (const [name, init] of EVERY) expect((await call(name, init)).status).toBe(404);
		expect(brandOf).not.toHaveBeenCalled();
		expect(admin).not.toHaveBeenCalled();
		expect(h.calls).toEqual([]);
	});
	it("takes the brand from the token: an Origin, a body field or a query don't change it", async () => {
		const { call, h, preview, tww } = await api();
		const filed = await call('file', json({ text: 'x', brand: 'other' }, { origin: SITE }));
		expect(filed.status).toBe(200);
		const { id } = await filed.json();
		expect((await h.real.getRequest(id))!.request.brand).toBe('tww');
		// The site's own Origin does not make this the site: approve is still refused.
		const approve = await call('event', json({ kind: 'approve', preview }, { origin: SITE }));
		expect(approve.status).toBe(403);
		const listed = await (await call('list', {}, undefined, '?brand=other&pr=58')).json();
		expect(listed.requests).toEqual([]);
		const all = await (await call('list', {}, undefined, '?brand=other')).json();
		expect(all.requests.map((r: { id: string }) => r.id).sort()).toEqual([id, tww].sort());
	});
	it('gives a session no email or name', async () => {
		const { call } = await api();
		expect(await (await call('session')).json()).toEqual({ admin: true, waiting: 1 });
	});
	it("serves the brand's file sandboxed, and 404 for the site's own", async () => {
		const { call, fileId, h } = await api();
		const res = await call('fileProxy', {}, fileId);
		expect(res.status).toBe(200);
		expect(res.headers.get('content-security-policy')).toBe("sandbox; default-src 'none'");
		const own = await h.real.putFile({ name: 'b.png', type: 'image/png', bytes: BYTES });
		await h.real.appendEvent(h.id, { kind: 'comment', body: 'x', author: ADMIN, files: [own] });
		expect((await call('fileProxy', {}, own)).status).toBe(404);
	});
	it('takes multipart uploads up to maxBody and refuses more (413)', async () => {
		const { call } = await api({ maxBody: 64 * 1024 });
		// Serialized first, so the post declares its length as a proxy's does.
		const form = async (size: number): Promise<RequestInit> => {
			const f = new FormData();
			f.set('text', 'x');
			f.append('file', new File([BYTES, new Uint8Array(size)], 'shot.png', { type: 'image/png' }));
			const r = new Request(SITE, { method: 'POST', body: f });
			const body = await r.arrayBuffer();
			return { method: 'POST', body, headers: { 'content-type': r.headers.get('content-type')!, 'content-length': String(body.byteLength) } };
		};
		expect((await call('file', await form(1024))).status).toBe(200);
		expect((await call('file', await form(128 * 1024))).status).toBe(413);
	});
	it('leaves the site API as it was: a storefront token is not an Origin', async () => {
		const w = await world();
		const site = createRequestApi({ store: w.h.deps.store, auth: { ...w.h.deps.auth, admin: async () => ADMIN }, config: w.h.deps.config, isPreview: false });
		const res = await site.file({ request: new Request(`${SITE}/admin/api/requests`, json({ text: 'x' })), params: {} });
		expect(res.status).toBe(403);
	});
});

describe("one storefront never uses another's session", () => {
	it("answers 401 when the session was issued for another brand than the token's", async () => {
		const w = await world();
		// The site's resolver, as a site writes it: the session must be the token's brand.
		const sessions: Record<string, { brand: string; user: AuthedUser }> = { 'tww-session': { brand: 'tww', user: ADMIN } };
		const admin = vi.fn(async ({ request }: { request: Request }, brand: string) => {
			const s = sessions[request.headers.get('x-sr-session') ?? ''];
			return s && s.brand === brand ? s.user : null;
		});
		const tokens: Record<string, string> = { 'tww-token': 'tww', 'other-token': 'other' };
		const handlers = createStorefrontApi({
			store: w.h.deps.store,
			auth: { ...w.h.deps.auth, admin },
			config: w.h.deps.config,
			isPreview: false,
			brandOf: async ({ request }) => tokens[request.headers.get('authorization') ?? ''] ?? null
		});
		const call = (token: string) =>
			handlers.list({ request: new Request(`${SITE}/api/x`, { headers: { authorization: token, 'x-sr-session': 'tww-session' } }), params: {} });
		expect((await call('other-token')).status).toBe(401);
		expect(admin).toHaveBeenLastCalledWith(expect.anything(), 'other');
		const own = await call('tww-token');
		expect(own.status).toBe(200);
		expect(admin).toHaveBeenLastCalledWith(expect.anything(), 'tww');
		expect((await own.json()).requests.map((r: { id: string }) => r.id)).toEqual([w.tww]);
	});
});

describe('through createStorefrontApi, another brand is a 404', () => {
	it('on get, on posting an event and on files; answer and comment work on its own', async () => {
		const w = await world();
		const other = createStorefrontApi({
			store: w.h.deps.store,
			auth: { ...w.h.deps.auth, admin: async () => ADMIN },
			config: w.h.deps.config,
			isPreview: false,
			brandOf: async () => 'other'
		});
		const own = createStorefrontApi({ ...{ store: w.h.deps.store, config: w.h.deps.config, isPreview: false }, auth: { ...w.h.deps.auth, admin: async () => ADMIN }, brandOf: async () => 'tww' });
		const ev = (kind: string): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, text: 'x' }) });
		const req = (init: RequestInit = {}) => new Request(`${SITE}/api/x`, init);
		expect((await other.get({ request: req(), params: { id: w.tww } })).status).toBe(404);
		expect((await other.event({ request: req(ev('comment')), params: { id: w.tww } })).status).toBe(404);
		expect((await other.fileProxy({ request: req(), params: { id: w.fileId } })).status).toBe(404);
		expect(w.h.writes()).toEqual([]);
		await w.h.real.casStatus(w.tww, 'preview', { status: 'question', waiting_on: 'admin' });
		expect((await own.event({ request: req(ev('answer')), params: { id: w.tww } })).status).toBe(200);
		expect((await own.event({ request: req(ev('comment')), params: { id: w.tww } })).status).toBe(200);
	});
});

describe('each lock holds alone', () => {
	/** The world's store, but listRequests ignores `brand`, as a careless adapter might; and every ListQuery is kept. */
	async function careless() {
		const w = await world();
		const queries: object[] = [];
		const store = new Proxy(w.h.deps.store, {
			get(target, name: string) {
				const f = (target as unknown as Record<string, (...a: unknown[]) => unknown>)[name];
				if (name !== 'listRequests') return f;
				return (q: { brand?: string | null }) => {
					queries.push(q);
					const { brand: _drop, ...rest } = q;
					return f.call(target, rest);
				};
			}
		});
		return { ...w, deps: { ...w.h.deps, store }, queries };
	}
	it("filters a storefront's list and count when the store does not", async () => {
		const { deps, tww } = await careless();
		expect((await flows.listRequests(deps, TWW, ADMIN)).map((r) => r.id)).toEqual([tww]);
		expect(await flows.listRequests(deps, OTHER, ADMIN)).toEqual([]);
		expect(await flows.waitingCount(deps, TWW, ADMIN)).toBe(1);
		expect(await flows.waitingCount(deps, OTHER, ADMIN)).toBe(0);
	});
	it("filters a preview's list and count when the store does not", async () => {
		const { deps, h } = await careless();
		expect((await flows.listRequests(deps, pr(57), ADMIN)).map((r) => r.id)).toEqual([h.id]);
		expect(await flows.waitingCount(deps, pr(57), ADMIN)).toBe(1);
	});
	it('asks the store for the scope: the brand for a storefront, brand null and the PR for a preview, nothing for the site', async () => {
		const { deps, queries } = await careless();
		await flows.listRequests(deps, TWW, ADMIN, { pr: 58 });
		await flows.waitingCount(deps, TWW, ADMIN);
		await flows.listRequests(deps, pr(57), ADMIN, { pr: 58 });
		await flows.waitingCount(deps, pr(57), ADMIN);
		await flows.listRequests(deps, MAIN, ADMIN);
		expect(queries).toMatchObject([
			{ brand: 'tww', pr: 58 },
			{ brand: 'tww', waitingOn: 'admin' },
			{ brand: null, pr: 57 },
			{ brand: null, pr: 57, waitingOn: 'admin' },
			{}
		]);
		expect(queries[4]).not.toHaveProperty('brand');
	});
});

describe("a request's preview link and store", () => {
	const config = { mainOrigin: SITE, previewHost: 'preview.example.com', siteName: 'example.com', storefrontPreviewHosts: { tww: 'preview.tww.example' } };
	it("passes a storefront request's link only on its own brand's preview host", () => {
		const tww = 'https://pr-13.preview.tww.example/cart';
		const site = 'https://pr-13.preview.example.com/';
		expect(safePreviewUrl(tww, config, 'tww')).toBe(tww);
		expect(safePreviewUrl(site, config, 'tww')).toBeNull();
		expect(safePreviewUrl(tww, config, null)).toBeNull();
		expect(safePreviewUrl(tww, config, 'other')).toBeNull();
		expect(safePreviewUrl(tww, config, 'hasOwnProperty')).toBeNull();
		expect(safePreviewUrl(site, config, null)).toBe(site);
		for (const bad of ['https://pr-13.preview.tww.example.evil.com/', 'https://pr-013.preview.tww.example/', 'http://pr-13.preview.tww.example/'])
			expect([bad, safePreviewUrl(bad, config, 'tww')]).toEqual([bad, null]);
	});
	it('refuses a storefront preview host that could widen the pattern, at start-up', async () => {
		const w = await world();
		const auth = { ...w.h.deps.auth, admin: async () => ADMIN };
		for (const host of ['.*', 'https://preview.tww.example', 'PREVIEW.tww.example'])
			expect(() => createRequestApi({ store: w.h.deps.store, auth, config: { ...config, storefrontPreviewHosts: { tww: host } }, isPreview: false })).toThrow();
	});
	it('tells the site which store each request is for', async () => {
		const { h, tww } = await world();
		const list = await flows.listRequests({ ...h.deps, config: { ...h.deps.config, storefrontPreviewHosts: { tww: 'preview.tww.example' } } }, MAIN, ADMIN);
		expect(Object.fromEntries(list.map((r) => [r.id, r.brand]))).toEqual({ [h.id]: null, [tww]: 'tww' });
		expect((await flows.getRequest(h.deps, MAIN, ADMIN, tww)).request.brand).toBe('tww');
	});
});
