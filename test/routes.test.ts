/** Ported from #57's site-requests-routes and admin-api tests: real Requests, no hook. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formOf, MAX_JSON } from '../src/lib/form.js';
import { createRequestApi } from '../src/lib/handlers.js';
import { createHook } from '../src/lib/hook.js';
import { MAX_FILES, MAX_REMOTE_TOTAL } from '../src/lib/shared.js';
import type { AuthedUser } from '../src/lib/store.js';
import { ADMIN, code, harness, KING } from './harness.js';

const MAIN = 'https://example.com';
const PREVIEW_57 = 'https://pr-57.preview.example.com';
const PREVIEW_58 = 'https://pr-58.preview.example.com';

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

async function api(user: AuthedUser | null = ADMIN) {
	const h = await harness();
	const handlers = createRequestApi({
		store: h.deps.store,
		auth: { ...h.deps.auth, admin: async () => user },
		config: h.deps.config,
		isPreview: false
	});
	const call = (name: keyof typeof handlers, path: string, origin: string | null, init: RequestInit = {}, id: string = h.id) =>
		handlers[name]({
			request: new Request(`${MAIN}${path}`, { ...init, headers: { ...init.headers, ...(origin ? { origin } : {}) } }),
			params: { id }
		});
	return { h, call };
}
const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const EVERY = [
	['session', '/admin/api/session', {}],
	['list', '/admin/api/requests', {}],
	['file', '/admin/api/requests', post({ text: 'x' })],
	['get', '/admin/api/requests/x', {}],
	['event', '/admin/api/requests/x/events', post({ kind: 'comment', text: 'x' })],
	['fileProxy', '/admin/api/files/x', {}]
] as const;

describe('admin API routes from a preview origin', () => {
	it('forces the list to its own PR, whatever ?pr= says', async () => {
		const { h, call } = await api();
		const res = await call('list', '/admin/api/requests?open=1&pr=58', PREVIEW_57);
		expect(res.status).toBe(200);
		expect((await res.json()).requests.map((r: { id: string }) => r.id)).toEqual([h.id]);
		expect((await (await call('list', '/admin/api/requests?pr=57', PREVIEW_58)).json()).requests).toEqual([]);
	});
	it('lets a same-origin list choose ?pr=, or none', async () => {
		const { call } = await api();
		const n = async (path: string) => (await (await call('list', path, null)).json()).requests.length;
		expect(await n('/admin/api/requests?pr=58')).toBe(0);
		expect(await n('/admin/api/requests?pr=57')).toBe(1);
		expect(await n('/admin/api/requests')).toBe(1);
	});
	it('refuses to file a new request (403) before reading the body', async () => {
		const { h, call } = await api();
		const read = [vi.spyOn(Request.prototype, 'text'), vi.spyOn(Request.prototype, 'formData')];
		expect((await call('file', '/admin/api/requests', PREVIEW_57, post({ text: 'x' }))).status).toBe(403);
		for (const spy of read) expect(spy).not.toHaveBeenCalled();
		expect(h.calls).toEqual([]);
	});
	it("refuses to show another PR's request (404); same-origin sees it", async () => {
		const { call } = await api();
		const status = async (origin: string | null) => (await call('get', '/admin/api/requests/x', origin)).status;
		expect(await status(PREVIEW_58)).toBe(404);
		expect(await status(PREVIEW_57)).toBe(200);
		expect(await status(null)).toBe(200);
	});
	it('refuses approve from a preview (403) and takes it from the site', async () => {
		const { h, call } = await api();
		const approve = post({ kind: 'approve', preview: h.latest });
		expect((await call('event', '/admin/api/requests/x/events', PREVIEW_57, approve)).status).toBe(403);
		expect(h.writes()).toEqual([]);
		expect((await call('event', '/admin/api/requests/x/events', MAIN, approve)).status).toBe(200);
		expect(await h.status()).toBe('shipping');
	});
});

describe('uploads', () => {
	const BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

	it("takes the site's multipart form, and gives the image back inline and sandboxed", async () => {
		const { call } = await api();
		const form = new FormData();
		form.set('text', 'Move the logo');
		form.set('where', '/pricing');
		form.set('ui', '1');
		form.append('file', new File([BYTES], 'shot.png', { type: 'image/png' }));
		const filed = await call('file', '/admin/api/requests', MAIN, { method: 'POST', body: form });
		expect(filed.status).toBe(200);
		const { id } = await filed.json();
		const got = await (await call('get', `/admin/api/requests/${id}`, null, {}, id)).json();
		expect(got.request).toMatchObject({ title: 'Move the logo', where: '/pricing', ui: true });
		const [file] = got.events[0].files;
		const res = await call('fileProxy', `/admin/api/files/${file.id}`, null, {}, file.id);
		expect([res.status, res.headers.get('content-type'), res.headers.get('content-disposition')]).toEqual([200, 'image/png', 'inline; filename="shot.png"']);
		expect(res.headers.get('content-security-policy')).toBe("sandbox; default-src 'none'");
		expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES);
	});

	it('takes a base64 file from a preview on its own PR', async () => {
		const { h, call } = await api();
		const res = await call('event', '/admin/api/requests/x/events', PREVIEW_57, post({ kind: 'more', files: [{ name: 'a.png', data: Buffer.from(BYTES).toString('base64') }] }));
		expect(res.status).toBe(200);
		expect((await h.events()).at(-1)!.files).toMatchObject([{ name: 'a.png', type: 'image/png' }]);
	});
});

describe('what a preview is told', () => {
	it('gets no email or name from session', async () => {
		const { call } = await api();
		expect(await (await call('session', '/admin/api/session', PREVIEW_57)).json()).toEqual({ admin: true, waiting: 1 });
		expect(await (await call('session', '/admin/api/session', null)).json()).toMatchObject({ email: ADMIN.email, name: ADMIN.name });
	});
	it('rejects ?pr=0 rather than let a store read it as every PR', async () => {
		const { call } = await api();
		expect((await call('list', '/admin/api/requests?pr=0', null)).status).toBe(400);
	});
});

describe('a preview deployment', () => {
	it('answers 404 from every handler without the hook, before auth or the store', async () => {
		const h = await harness();
		const admin = vi.fn(async () => ADMIN);
		const handlers = createRequestApi({
			store: h.deps.store,
			auth: { ...h.deps.auth, admin },
			config: h.deps.config,
			isPreview: true
		});
		for (const [name, path, init] of EVERY)
			expect((await handlers[name]({ request: new Request(`${MAIN}${path}`, init), params: { id: h.id } })).status).toBe(404);
		expect(admin).not.toHaveBeenCalled();
		expect(h.calls).toEqual([]);
	});
});

describe('a body with no declared length', () => {
	const chunked = (type: string, size: number) => {
		let sent = 0;
		let cancelled = false;
		const body = new ReadableStream({
			pull: (c) => (sent >= size ? c.close() : (c.enqueue(new Uint8Array(65536)), void (sent += 65536))),
			cancel: () => void (cancelled = true)
		});
		const request = new Request(MAIN, { method: 'POST', headers: { 'content-type': type }, body, duplex: 'half' } as RequestInit);
		return { request, read: () => sent, cancelled: () => cancelled };
	};
	it('stops reading at the cap and answers 413', async () => {
		for (const type of ['application/json', 'multipart/form-data; boundary=x']) {
			const s = chunked(type, 100 * 1048576);
			expect(await code(formOf(s.request, 'x', 1048576))).toBe(413);
			expect(s.read()).toBeLessThan(2 * 1048576);
			expect(s.cancelled()).toBe(true);
		}
	});
});

describe('a bad config', () => {
	it('throws at start-up, for the handlers and the hook', async () => {
		const { h } = await api();
		for (const bad of [{ previewHost: '.*' }, { previewHost: 'https://preview.example.com' }, { mainOrigin: 'https://example.com/' }, { mainOrigin: 'example.com' }]) {
			const config = { ...h.deps.config, ...bad };
			const auth = { ...h.deps.auth, admin: async () => ADMIN };
			expect(() => createRequestApi({ store: h.deps.store, auth, config, isPreview: false })).toThrow();
			expect(() => createHook({ ...config, isPreview: false })).toThrow();
		}
	});
});

describe('who gets in', () => {
	it('a write from an unknown or missing Origin is refused without relying on the site', async () => {
		const { h, call } = await api();
		for (const origin of [null, 'https://evil.com', 'http://localhost:5173', `${PREVIEW_57}.evil.com`])
			for (const [name, path, init] of [EVERY[2], EVERY[4]])
				expect((await call(name, path, origin, init)).status).toBe(403);
		expect(h.calls).toEqual([]);
	});
	it('every handler answers 401 with no admin, before any store call', async () => {
		const { h, call } = await api(null);
		for (const [name, path, init] of EVERY) expect([name, (await call(name, path, MAIN, init)).status]).toEqual([name, 401]);
		expect(h.calls).toEqual([]);
	});
	it('gives the king nothing on the admin routes', async () => {
		const { h, call } = await api(KING);
		for (const [name, path, init] of EVERY) expect([name, (await call(name, path, MAIN, init)).status]).toEqual([name, 403]);
		expect(h.calls).toEqual([]);
	});
	it('does not tell the caller why something broke', async () => {
		const { h, call } = await api();
		h.fail.create = true;
		const res = await call('file', '/admin/api/requests', MAIN, post({ text: 'x' }));
		expect(res.status).toBe(500);
		expect(await res.json()).toEqual({ ok: false, error: 'Something went wrong.' });
	});
});

const jsonPost = (body: unknown, headers: Record<string, string> = {}) =>
	new Request(`${MAIN}/admin/api/requests/x/events`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', ...headers },
		body: JSON.stringify(body)
	});
const b64 = (n: number) => Buffer.alloc(n, 1).toString('base64');

describe('formOf (JSON, the preview bar)', () => {
	it('keeps every field the bar sends, preview included', async () => {
		const f = await formOf(jsonPost({ kind: 'approve', text: 'ok', preview: 'p-1', ui: true, other: 'x' }), 'x');
		expect([...f.keys()].sort()).toEqual(['kind', 'preview', 'text', 'ui']);
		expect(f.get('preview')).toBe('p-1');
	});
	it('takes files up to 15 MB in all, as base64', async () => {
		const half = MAX_REMOTE_TOTAL / 2;
		const f = await formOf(jsonPost({ kind: 'more', files: [{ name: 'a.png', data: b64(half) }, { name: 'b.png', data: b64(half) }] }), 'x');
		expect(f.getAll('file').length).toBe(2);
	});
	it('refuses (413) more than 15 MB of files, even when the body would fit the old cap', async () => {
		const files = [{ data: b64(MAX_REMOTE_TOTAL / 2) }, { data: b64(MAX_REMOTE_TOTAL / 2 + 1) }];
		expect(await code(formOf(jsonPost({ kind: 'more', files }), 'x'))).toBe(413);
	});
	it('refuses (422) more than MAX_FILES entries before decoding any, empty ones included', async () => {
		const seven = Array.from({ length: MAX_FILES + 1 }, () => ({ data: '' }));
		expect(await code(formOf(jsonPost({ kind: 'more', files: seven }), 'x'))).toBe(422);
		const six = Array.from({ length: MAX_FILES }, () => ({ name: 'a.png', data: b64(3) }));
		expect((await formOf(jsonPost({ kind: 'more', files: six }), 'x')).getAll('file').length).toBe(MAX_FILES);
	});
	it('a million empty entries are refused fast and without the memory (review-jc-53 S1)', async () => {
		const body = `{"kind":"more","files":[${Array(1_000_000).fill('{"data":""}').join(',')}]}`;
		const before = process.memoryUsage().rss;
		const t = Date.now();
		const req = new Request(`${MAIN}/admin/api/requests/x/events`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body
		});
		expect(await code(formOf(req, 'x', 20 * 1048576))).toBe(422);
		expect(Date.now() - t).toBeLessThan(2000);
		expect(process.memoryUsage().rss - before).toBeLessThan(300 * 1048576);
	});
	it('refuses (422) a multipart body with more parts than files and fields, before parsing', async () => {
		const multipart = async (f: FormData) => {
			const r = new Request(`${MAIN}/admin/api/requests`, { method: 'POST', body: f });
			const type = r.headers.get('content-type')!;
			return new Request(`${MAIN}/admin/api/requests`, { method: 'POST', headers: { 'content-type': type }, body: await r.arrayBuffer() });
		};
		const many = new FormData();
		many.set('text', 'x');
		for (let i = 0; i < MAX_FILES + 7; i++) many.append('file', new File([], `${i}.png`));
		expect(await code(formOf(await multipart(many), 'x'))).toBe(422);
		const ok = new FormData();
		ok.set('text', 'x');
		ok.set('title', 't');
		for (let i = 0; i < MAX_FILES; i++) ok.append('file', new File([new Uint8Array([1])], `${i}.png`));
		expect((await formOf(await multipart(ok), 'x')).getAll('file').length).toBe(MAX_FILES);
	});
	it('refuses (400) a multipart body with no boundary', async () => {
		const req = new Request(`${MAIN}/admin/api/requests`, { method: 'POST', headers: { 'content-type': 'multipart/form-data' }, body: 'x' });
		expect(await code(formOf(req, 'x'))).toBe(400);
	});
	it('refuses (413) a declared length over the JSON cap before reading', async () => {
		expect(MAX_JSON).toBeLessThan(21 * 1048576);
		expect(await code(formOf(jsonPost({ kind: 'more' }, { 'content-length': String(MAX_JSON + 1) }), 'x'))).toBe(413);
	});
});

describe('no email reaches a preview origin', () => {
	const users = [
		{ id: ADMIN.id, email: 'james@x.com', name: null },
		{ id: ADMIN.id, email: 'james@x.com', name: ' ' },
		{ id: ADMIN.id, email: 'james@x.com', name: 'james@x.com' },
		{ id: ADMIN.id, email: 'james@x.com', name: 'James' },
		{ id: KING.id, email: 'king@x.com', name: '' }
	];
	const shown = ['Admin', 'Admin', 'Admin', 'James', 'Agent'];

	/** A request with an event by each of `users`, and a file, as a preview of its PR sees it. */
	async function seeded(rejected?: string) {
		const made = await api({ ...ADMIN, name: null });
		const { h } = made;
		h.fail.rejected = rejected;
		const file = await h.real.putFile({ name: 'shot.png', type: 'image/png', bytes: new Uint8Array([1]) });
		for (const [i, author] of users.entries())
			await h.real.appendEvent(h.id, { kind: 'comment', body: 'hi', author, files: i ? [] : [file] });
		return { ...made, file };
	}

	for (const [name, path, init] of EVERY)
		it(`${name}: no "@" in the body or the headers`, async () => {
			for (const rejected of [undefined, 'james@x.com was removed']) {
				const { h, call, file } = await seeded(rejected);
				const res = await call(name, path, PREVIEW_57, init, name === 'fileProxy' ? file : h.id);
				expect(res.status).not.toBe(500);
				expect((await res.text()) + JSON.stringify([...res.headers])).not.toContain('@');
			}
		});

	it('shows Admin, or Agent for the king, in place of an empty or "@" name', async () => {
		const { call } = await seeded();
		const body = await (await call('get', '/admin/api/requests/x', PREVIEW_57)).json();
		expect(body.events.slice(-users.length).map((e: { author: string }) => e.author)).toEqual(shown);
	});
	it('keeps the email fallback on the site itself', async () => {
		const { call } = await seeded();
		const body = await (await call('get', '/admin/api/requests/x', null)).json();
		expect(body.events.slice(-users.length)[0].author).toBe('james@x.com');
	});
});
