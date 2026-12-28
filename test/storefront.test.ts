/** A storefront's server calls with its own token: storefront scope, brand from the token, no approve. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { previewBody } from '../src/lib/agent.js';
import * as flows from '../src/lib/flows.js';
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
