/** The king's routes (createKingApi) over a memory store, through real Requests. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { previewBody } from '../src/lib/agent.js';
import { addAdminEvent } from '../src/lib/flows.js';
import { createRequestApi } from '../src/lib/handlers.js';
import { createKingApi, kingTokenOk, MIN_KING_TOKEN, type KingApiConfig } from '../src/lib/king.js';
import { isKingApi } from '../src/lib/paths.js';
import { afterAdmin, afterKing, actionsFor, ADMIN_KINDS, commitMatches, KING_KINDS, STATUSES, type Status } from '../src/lib/shared.js';
import { ADMIN, harness, KING, MAIN, SHA } from './harness.js';

const SITE = 'https://example.com';
const TOKEN = 'k'.repeat(MIN_KING_TOKEN);
const B = 'b'.repeat(40);
const REPOS = { site: 'acme/site', brands: { tww: 'acme/tww-shop' } };

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

async function king(seed: Parameters<typeof harness>[0] = {}, extra: Partial<KingApiConfig<{ request: Request }>> = {}) {
	const h = await harness(seed);
	h.deps.config = { ...h.deps.config, previewBrands: ['tww'], storefrontPreviewHosts: { zed: 'preview.zed.shop' } };
	const api = createKingApi({
		store: h.deps.store,
		auth: h.deps.auth,
		config: h.deps.config,
		isKing: ({ request }) => kingTokenOk(request, TOKEN),
		repos: REPOS,
		isPreview: false,
		pollMs: 5,
		...extra
	});
	const call = (name: keyof typeof api, path: string, init: RequestInit & { token?: string | null } = {}, id: string = h.id) => {
		const { token = TOKEN, ...rest } = init;
		const headers: Record<string, string> = { ...(rest.headers as Record<string, string>) };
		if (token !== null) headers.authorization = `Bearer ${token}`;
		return api[name]({ request: new Request(`${SITE}/api/site-requests/king${path}`, { ...rest, headers }), params: { id } });
	};
	const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
	const postEv = (body: unknown, id = h.id) => call('post', `/requests/${id}/events`, json(body), id);
	const approve = async () =>
		addAdminEvent(h.deps, MAIN, ADMIN, h.id, { kind: 'approve', text: '', files: [], preview: h.latest });
	return { h, api, call, json, postEv, approve };
}

describe('king token', () => {
	const req = (auth?: string) => new Request(SITE, { headers: auth ? { authorization: auth } : {} });
	it('accepts the exact bearer token only', async () => {
		expect(await kingTokenOk(req(`Bearer ${TOKEN}`), TOKEN)).toBe(true);
		expect(await kingTokenOk(req(`Bearer ${TOKEN}x`), TOKEN)).toBe(false);
		expect(await kingTokenOk(req(`bearer ${TOKEN}`), TOKEN)).toBe(false);
		expect(await kingTokenOk(req(TOKEN), TOKEN)).toBe(false);
		expect(await kingTokenOk(req(), TOKEN)).toBe(false);
	});
	it('refuses everything when the token is unset or shorter than 32 characters', async () => {
		const short = 'k'.repeat(MIN_KING_TOKEN - 1);
		expect(await kingTokenOk(req(`Bearer ${short}`), short)).toBe(false);
		expect(await kingTokenOk(req('Bearer '), '')).toBe(false);
		expect(await kingTokenOk(req('Bearer undefined'), undefined)).toBe(false);
	});
	it('every king route answers 401 without it, and 404 on a preview deployment', async () => {
		const { h, call } = await king();
		for (const name of ['list', 'show', 'shipCheck', 'ship', 'release', 'file', 'events', 'repos'] as const) {
			expect((await call(name, '/x', { token: null })).status).toBe(401);
			expect((await call(name, '/x', { token: 'nope'.repeat(10) })).status).toBe(401);
		}
		const before = (await h.events()).length;
		expect((await call('post', '/x', { method: 'POST', token: null, body: '{}', headers: { 'content-type': 'application/json' } })).status).toBe(401);
		expect((await h.events()).length).toBe(before);
		const prev = await king({}, { isPreview: true });
		for (const name of ['list', 'show', 'post', 'shipCheck', 'ship', 'release', 'file', 'events', 'repos'] as const)
			expect((await prev.call(name, '/x', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status, name).toBe(404);
	});
	it('the admin routes never accept the king token', async () => {
		const h = await harness();
		// The site's admin() reads its session; a bearer header is no session.
		const api = createRequestApi({ store: h.deps.store, auth: { ...h.deps.auth, admin: async () => null }, config: h.deps.config, isPreview: false });
		const res = await api.list({ request: new Request(`${SITE}/admin/api/requests`, { headers: { authorization: `Bearer ${TOKEN}` } }), params: {} });
		expect(res.status).toBe(401);
	});
	it('isKingApi names the king routes and nothing else', () => {
		expect(isKingApi('/api/site-requests/king/requests')).toBe(true);
		expect(isKingApi('/api/site-requests/%6bing/requests')).toBe(true);
		expect(isKingApi('/api/site-requests/kingdom')).toBe(false);
		expect(isKingApi('/admin/api/requests')).toBe(false);
	});
});

describe('king kinds and moves', () => {
	it('the king posts only its own kinds; an admin posts only admin kinds', async () => {
		const { h, postEv } = await king();
		for (const kind of ADMIN_KINDS) expect((await postEv({ kind, body: 'x' })).status).toBe(400);
		expect((await postEv({ kind: 'filed', body: 'x' })).status).toBe(400);
		for (const kind of KING_KINDS)
			await expect(addAdminEvent(h.deps, MAIN, ADMIN, h.id, { kind: kind as never, text: 'x', files: [] })).rejects.toMatchObject({ status: 400 });
	});
	it('every king event sets waiting_on from its status', () => {
		expect(afterKing('question', 'working')).toEqual({ status: 'question', waiting_on: 'admin' });
		expect(afterKing('preview', 'working')).toEqual({ status: 'preview', waiting_on: 'admin' });
		expect(afterKing('reply', 'preview')).toEqual({ status: 'preview', waiting_on: 'admin' });
		expect(afterKing('status', 'new', 'working')).toEqual({ status: 'working', waiting_on: 'king' });
		expect(afterKing('declined', 'new')).toEqual({ status: 'declined', waiting_on: 'none' });
	});
	it('the king can never set shipping or merging, and live only from merging (or back from reverting)', () => {
		for (const from of STATUSES) {
			for (const kind of ['status', 'reply'] as const) {
				expect(afterKing(kind, from, 'shipping')?.status === 'shipping').toBe(from === 'shipping');
				expect(afterKing(kind, from, 'merging')?.status === 'merging').toBe(from === 'merging');
			}
			expect(afterKing('live', from) !== null).toBe(from === 'merging');
		}
		expect(afterKing('status', 'reverting', 'live')?.status).toBe('live');
		expect(afterKing('status', 'preview', 'live')).toBeNull();
	});
	it('afterKing over every kind x from x to matches the table (S6e)', () => {
		// The only moves; everything else is null. A note (no --status, or the status it has) is allowed from anywhere.
		const MOVES: Record<string, string> = {
			'question new': 'question', 'question working': 'question', 'question question': 'question', 'question preview': 'question',
			'preview new': 'preview', 'preview working': 'preview', 'preview question': 'preview', 'preview preview': 'preview', 'preview shipping': 'preview',
			'live merging': 'live',
			'declined new': 'declined', 'declined working': 'declined', 'declined question': 'declined', 'declined preview': 'declined', 'declined shipping': 'declined'
		};
		const SET: Record<string, string[]> = {
			working: ['new', 'question', 'preview', 'shipping', 'merging'],
			reverted: ['reverting'],
			live: ['reverting']
		};
		const IMPLIED: Record<string, string> = { question: 'question', preview: 'preview', live: 'live', declined: 'declined' };
		for (const kind of KING_KINDS)
			for (const from of STATUSES)
				for (const to of [undefined, ...STATUSES]) {
					let want: string | null;
					if (kind === 'status' || kind === 'reply') want = to === undefined || to === from ? from : SET[to]?.includes(from) ? to : null;
					else want = to !== undefined && to !== IMPLIED[kind] ? null : (MOVES[`${kind} ${from}`] ?? null);
					expect(afterKing(kind, from, to)?.status ?? null, `${kind} ${from} -> ${to}`).toBe(want);
				}
	});
	it('a kind that implies a status refuses another', () => {
		expect(afterKing('preview', 'working', 'working')).toBeNull();
		expect(afterKing('question', 'working', 'question')).toEqual({ status: 'question', waiting_on: 'admin' });
		expect(afterKing('status', 'working', 'bogus' as Status)).toBeNull();
	});
	it('from merging an admin may only comment (S4)', () => {
		expect(actionsFor('merging')).toEqual([]);
		for (const kind of ADMIN_KINDS) expect(afterAdmin(kind, 'merging') !== null).toBe(kind === 'comment');
	});
	it('question and reply need a body; a refused move writes nothing', async () => {
		const { h, postEv } = await king();
		expect((await postEv({ kind: 'question' })).status).toBe(400);
		h.calls.length = 0;
		expect((await postEv({ kind: 'live' })).status).toBe(409);
		expect(h.writes()).toEqual([]);
		const ok = await postEv({ kind: 'reply', body: 'on it', status: 'working' });
		expect(await ok.json()).toEqual({ ok: true, status: 'working' });
		const last = (await h.events()).at(-1)!;
		expect(last).toMatchObject({ kind: 'reply', body: 'on it', author: { id: KING.id } });
	});
	it('a king id that fails moves nothing: no status without its event (S4)', async () => {
		const t = await king();
		await t.approve();
		await t.call('ship', `/requests/${t.h.id}/ship`, t.json({ sha: SHA }));
		expect(await t.h.status()).toBe('merging');
		t.h.deps.auth.kingId = async () => {
			throw new Error('auth down');
		};
		for (const body of [{ kind: 'live' }, { kind: 'status', status: 'working', body: 'x' }]) {
			t.h.calls.length = 0;
			expect((await t.postEv(body)).status).toBe(500);
			expect(t.h.writes()).toEqual([]);
			expect(await t.h.status()).toBe('merging');
		}
		const d = await king({ status: 'working' });
		d.h.deps.auth.kingId = async () => {
			throw new Error('auth down');
		};
		expect((await d.postEv({ kind: 'declined', body: 'no' })).status).toBe(500);
		expect(await d.h.status()).toBe('working');
	});
	it('a king post that loses its compare-and-set is a 409 with no event', async () => {
		const { h, postEv } = await king();
		const before = (await h.events()).length;
		h.fail.cas = true;
		expect((await postEv({ kind: 'question', body: '?' })).status).toBe(409);
		expect((await h.events()).length).toBe(before);
		expect(await h.status()).toBe('preview');
	});
	it('a non-string status or body is a 400, not dropped (N4)', async () => {
		const { h, postEv } = await king();
		h.calls.length = 0;
		expect((await postEv({ kind: 'status', status: 5, body: 'x' })).status).toBe(400);
		expect((await postEv({ kind: 'reply', body: ['x'] })).status).toBe(400);
		expect(h.writes()).toEqual([]);
	});
	it('a failed event write moves the status back', async () => {
		const { h, postEv } = await king();
		h.fail.event = true;
		expect((await postEv({ kind: 'question', body: '?' })).status).toBe(500);
		expect(await h.status()).toBe('preview');
	});
});

describe('post preview', () => {
	const preview = (pr: number, url: string, sha: string = B) => ({ kind: 'preview', body: 'look', sha, pr, preview: url });
	it('links the PR and URL and writes the commit line', async () => {
		const { h, postEv } = await king({ status: 'working', pr: null });
		const res = await postEv(preview(9, 'https://pr-9.preview.example.com/shop'));
		expect(await res.json()).toEqual({ ok: true, status: 'preview' });
		const { request, events } = (await h.real.getRequest(h.id))!;
		expect(request).toMatchObject({ pr_number: 9, preview_url: 'https://pr-9.preview.example.com/shop', waiting_on: 'admin' });
		expect(events.at(-1)!.body).toBe(previewBody(B, 'look'));
	});
	it('refuses without a full sha, a PR number or a URL, writing nothing', async () => {
		const { h, postEv } = await king({ status: 'working' });
		h.calls.length = 0;
		for (const bad of [
			{ ...preview(9, 'https://pr-9.preview.example.com'), sha: undefined },
			preview(9, 'https://pr-9.preview.example.com', B.slice(1)),
			preview(9, 'https://pr-9.preview.example.com', 'g'.repeat(40)),
			{ ...preview(9, 'https://pr-9.preview.example.com'), pr: undefined },
			{ ...preview(9, 'https://pr-9.preview.example.com'), pr: '9' },
			{ ...preview(9, ''), preview: undefined }
		])
			expect((await postEv(bad)).status).toBe(400);
		expect(h.writes()).toEqual([]);
	});
	it('the URL must be the request\'s own preview host, for that very PR (N2)', async () => {
		const { postEv } = await king({ status: 'working' });
		for (const url of [
			'https://pr-10.preview.example.com', // another PR
			'https://pr-9-tww.preview.example.com', // a brand's preview, for a site request
			'https://example.com/', // the site itself
			'https://pr-9.preview.example.com.evil.com',
			'http://pr-9.preview.example.com',
			'https://pr-09.preview.example.com',
			'https://pr-9.preview.example.com@evil.example/',
			'javascript:alert(1)',
			'https://pr-9.preview.example.com/\x1b[2J', // N3: control and format characters, and length
			'https://pr-9.preview.example.com/\u202egnp.exe',
			`https://pr-9.preview.example.com/${'a'.repeat(500)}`
		])
			expect((await postEv(preview(9, url))).status, url).toBe(400);
		expect((await postEv(preview(9, 'https://pr-9.preview.example.com'))).status).toBe(200);
	});
	it('a brand request links only to its own brand\'s preview of that PR', async () => {
		const t = await king();
		const { id } = await t.h.real.createRequest({ title: 'tww', body: 'b', where: null, ui: false, brand: 'tww' }, { body: 'b', author: ADMIN, files: [] });
		for (const url of ['https://pr-5.preview.example.com', 'https://pr-6-tww.preview.example.com', 'https://pr-5-zzz.preview.example.com'])
			expect((await t.postEv(preview(5, url), id)).status, url).toBe(400);
		expect((await t.postEv(preview(5, 'https://pr-5-tww.preview.example.com'), id)).status).toBe(200);
		const z = await t.h.real.createRequest({ title: 'zed', body: 'b', where: null, ui: false, brand: 'zed' }, { body: 'b', author: ADMIN, files: [] });
		expect((await t.postEv(preview(5, 'https://pr-6.preview.zed.shop'), z.id)).status).toBe(400);
		expect((await t.postEv(preview(5, 'https://pr-5.preview.zed.shop'), z.id)).status).toBe(200);
	});
	it('--sha, --pr and --preview go with a preview only', async () => {
		const { postEv } = await king();
		expect((await postEv({ kind: 'reply', body: 'x', sha: B })).status).toBe(400);
	});
	it('a new preview after an approve voids it: back to preview, waiting on the admin', async () => {
		const t = await king();
		await t.approve();
		expect(await t.h.status()).toBe('shipping');
		await t.postEv(preview(57, 'https://pr-57.preview.example.com'));
		expect(await t.h.status()).toBe('preview');
	});
	it('an approve of the older preview that lands mid-post is handed back, not left stuck in shipping', async () => {
		const t = await king();
		// The approve runs right after the king's status move, before its preview event is written.
		let once = true;
		const real = t.h.real.appendEvent.bind(t.h.real);
		t.h.real.appendEvent = async (id, e) => {
			if (once && e.kind === 'preview') {
				once = false;
				await t.h.real.casStatus(id, 'preview', { status: 'shipping', waiting_on: 'king' });
				await real(id, { kind: 'approve', body: `Preview ${t.h.latest}`, author: ADMIN, files: [] });
			}
			return real(id, e);
		};
		const res = await t.postEv(preview(57, 'https://pr-57.preview.example.com'));
		expect((await res.json()).status).toBe('preview');
		expect(await t.h.status()).toBe('preview');
	});
	it('an approve of the new preview itself stands', async () => {
		const t = await king();
		await t.postEv(preview(57, 'https://pr-57.preview.example.com'));
		const latest = (await t.h.events()).at(-1)!.id;
		await addAdminEvent(t.h.deps, MAIN, ADMIN, t.h.id, { kind: 'approve', text: '', files: [], preview: latest });
		expect(await t.h.status()).toBe('shipping');
	});
});

describe('ship-check and the merging claim (S4)', () => {
	const ship = (t: Awaited<ReturnType<typeof king>>, sha: string = SHA) =>
		t.call('ship', `/requests/${t.h.id}/ship`, t.json({ sha }));
	it('the dry run answers with repo, pr and sha and claims nothing', async () => {
		const t = await king();
		await t.approve();
		const res = await t.call('shipCheck', `/requests/${t.h.id}/ship`);
		expect(await res.json()).toEqual({ ok: true, repo: 'acme/site', pr: 57, sha: SHA });
		expect(await t.h.status()).toBe('shipping');
	});
	it('claims shipping -> merging, writes a status event, and a second claim is refused', async () => {
		const t = await king();
		await t.approve();
		const res = await ship(t);
		expect(await res.json()).toEqual({ ok: true, repo: 'acme/site', pr: 57, sha: SHA });
		expect(await t.h.status()).toBe('merging');
		expect((await t.h.events()).at(-1)).toMatchObject({ kind: 'status', body: `Merging acme/site PR #57 at ${SHA}` });
		const again = await ship(t);
		expect(again.status).toBe(409);
		expect((await again.json()).error).toContain(`Already claimed: merging acme/site PR #57 at ${SHA}`);
		const dry = await (await t.call('shipCheck', `/requests/${t.h.id}/ship`)).json();
		expect(dry).toEqual({ ok: false, reason: `already claimed: merging acme/site PR #57 at ${SHA}` });
	});
	it('refuses before the claim when the PR head is not the approved commit', async () => {
		const t = await king();
		await t.approve();
		t.h.calls.length = 0;
		expect((await ship(t, B)).status).toBe(409);
		expect((await ship(t, 'abc')).status).toBe(400);
		expect(t.h.writes()).toEqual([]);
		expect(await t.h.status()).toBe('shipping');
	});
	it('refuses when not approved, or approved by someone off the list', async () => {
		const t = await king();
		expect((await ship(t)).status).toBe(409);
		await t.approve();
		t.h.fail.approvers = { allow: [ADMIN.email], deny: [ADMIN.email] };
		expect((await ship(t)).status).toBe(409);
		t.h.fail.approvers = { allow: [], deny: [] };
		expect((await ship(t)).status).toBe(409);
		expect(await t.h.status()).toBe('shipping');
	});
	it('fails closed at 500 or more events', async () => {
		const t = await king();
		await t.approve();
		for (let i = 0; i < 500; i++) await t.h.real.appendEvent(t.h.id, { kind: 'comment', body: 'x', author: ADMIN, files: [] });
		expect((await ship(t)).status).toBe(409);
		expect(await t.h.status()).toBe('shipping');
	});
	it('a lost claim (the status moved first) is a 409 with nothing written', async () => {
		const t = await king();
		await t.approve();
		t.h.fail.beforeCas = async () => void (await t.h.real.casStatus(t.h.id, 'shipping', { status: 'working', waiting_on: 'king' }));
		expect((await ship(t)).status).toBe(409);
		expect(await t.h.status()).toBe('working');
	});
	it('gives the request back when it changed during the claim', async () => {
		const t = await king();
		await t.approve();
		// Between the check and the claim: More changes, a new preview and its approve (same status, another sha).
		t.h.fail.beforeCas = async () => {
			await t.h.real.appendEvent(t.h.id, { kind: 'more', body: 'x', author: ADMIN, files: [] });
			await t.h.real.appendEvent(t.h.id, { kind: 'preview', body: previewBody(B, ''), author: KING, files: [] });
		};
		expect((await ship(t)).status).toBe(409);
		expect(await t.h.status()).toBe('shipping');
	});
	it('refuses an approved request of a brand with no repository configured (S6a)', async () => {
		const t = await king();
		const { id } = await t.h.real.createRequest({ title: 'x', body: 'b', where: null, ui: false, brand: 'zed' }, { body: 'b', author: ADMIN, files: [] });
		const p = await t.h.real.appendEvent(id, { kind: 'preview', body: previewBody(SHA, ''), author: KING, files: [] });
		await t.h.real.setPreview(id, { pr_number: 5, preview_url: 'https://pr-5.preview.zed.shop' });
		await t.h.real.appendEvent(id, { kind: 'approve', body: `Preview ${p.id}`, author: ADMIN, files: [] });
		await t.h.real.casStatus(id, 'new', { status: 'shipping', waiting_on: 'king' });
		const dry = await (await t.call('shipCheck', `/requests/${id}/ship`, {}, id)).json();
		expect(dry).toEqual({ ok: false, reason: 'no repository is configured for brand zed' });
		const res = await t.call('ship', `/requests/${id}/ship`, t.json({ sha: SHA }), id);
		expect(res.status).toBe(409);
		expect((await res.json()).error).toBe('No repository is configured for brand zed.');
		expect((await t.h.real.getRequest(id))!.request.status).toBe('shipping');
	});
	it('a claim lost to another claim (shipping -> merging first) is a 409 that writes nothing (S6b)', async () => {
		const t = await king();
		await t.approve();
		const before = (await t.h.events()).length;
		t.h.fail.beforeCas = async () => void (await t.h.real.casStatus(t.h.id, 'shipping', { status: 'merging', waiting_on: 'king' }));
		const res = await ship(t);
		expect(res.status).toBe(409);
		expect((await res.json()).error).toContain('changed just now');
		expect((await t.h.events()).length).toBe(before);
	});
	it('a store error in the re-check after the claim gives the request back (S3)', async () => {
		const t = await king();
		await t.approve();
		const real = t.h.real.getRequest.bind(t.h.real);
		let n = 0;
		t.h.real.getRequest = async (id) => {
			// The first read is the check, the second the re-check after the claim.
			if (++n === 2) throw new Error('db blip');
			return real(id);
		};
		expect((await ship(t)).status).toBe(500);
		t.h.real.getRequest = real;
		expect(await t.h.status()).toBe('shipping');
		expect((await t.h.events()).some((e) => e.body?.startsWith('Merging'))).toBe(false);
		expect((await ship(t)).status).toBe(200);
		expect(await t.h.status()).toBe('merging');
	});
	it('live only from merging; release goes back to shipping with the reason; neither leaves it stuck', async () => {
		const t = await king();
		await t.approve();
		expect((await t.postEv({ kind: 'live' })).status).toBe(409);
		await ship(t);
		const rel = (reason: string) => t.call('release', `/requests/${t.h.id}/release`, t.json({ reason }));
		expect((await rel('')).status).toBe(400);
		expect(await (await rel('CI red')).json()).toEqual({ ok: true, status: 'shipping' });
		expect((await t.h.events()).at(-1)).toMatchObject({ kind: 'status', body: 'Not merged: CI red' });
		expect((await rel('again')).status).toBe(409);
		// Claim again, then live.
		await ship(t);
		expect(await (await t.postEv({ kind: 'live', body: 'merged' })).json()).toEqual({ ok: true, status: 'live' });
		expect((await t.h.real.getRequest(t.h.id))!.request.waiting_on).toBe('none');
	});
	it('a failed merge can also go back to working', async () => {
		const t = await king();
		await t.approve();
		await ship(t);
		expect(await (await t.postEv({ kind: 'status', status: 'working', body: 'conflict' })).json()).toEqual({ ok: true, status: 'working' });
	});
	it('an admin can only comment while merging', async () => {
		const t = await king();
		await t.approve();
		await ship(t);
		for (const kind of ['more', 'drop', 'approve', 'revert', 'reopen'] as const)
			await expect(addAdminEvent(t.h.deps, MAIN, ADMIN, t.h.id, { kind, text: 'x', files: [], preview: t.h.latest })).rejects.toMatchObject({ status: 409 });
		await addAdminEvent(t.h.deps, MAIN, ADMIN, t.h.id, { kind: 'comment', text: 'hi', files: [] });
		expect(await t.h.status()).toBe('merging');
	});
});

describe('the events feed', () => {
	it('skips the king\'s own events but moves past them, and waits for something new', async () => {
		const t = await king();
		const head = (await (await t.call('events', '/events?head=1')).json()).cursor;
		await t.postEv({ kind: 'reply', body: 'mine' });
		const empty = await (await t.call('events', `/events?after=${head}&wait=0`)).json();
		expect(empty.events).toEqual([]);
		expect(empty.cursor).not.toBe(head);
		setTimeout(() => void addAdminEvent(t.h.deps, MAIN, ADMIN, t.h.id, { kind: 'comment', text: 'hello', files: [] }), 20);
		const got = await (await t.call('events', `/events?after=${empty.cursor}&wait=5`)).json();
		expect(got.events).toHaveLength(1);
		expect(got.events[0]).toMatchObject({ kind: 'comment', request: t.h.id, title: 't', author: ADMIN.email });
		expect(got.events[0].body).toBeUndefined();
	});
	it('a cursor it did not make is a 400 bad_cursor', async () => {
		const t = await king();
		const res = await t.call('events', '/events?after=nope');
		expect(res.status).toBe(400);
		expect((await res.json()).error).toBe('bad_cursor');
	});
	it('a store that fails is a 500, not bad_cursor (which would reset the watcher past events)', async () => {
		const t = await king();
		const head = (await (await t.call('events', '/events?head=1')).json()).cursor;
		t.h.real.listEvents = async () => {
			throw new Error('db down');
		};
		expect((await t.call('events', `/events?after=${head}`)).status).toBe(500);
	});
	it('one failed query is a 500 even when the store answers again at once (S5)', async () => {
		const t = await king();
		const head = (await (await t.call('events', '/events?head=1')).json()).cursor;
		const real = t.h.real.listEvents.bind(t.h.real);
		let once = true;
		t.h.real.listEvents = async (q) => {
			if (once) {
				once = false;
				throw new Error('connection reset');
			}
			return real(q);
		};
		expect((await t.call('events', `/events?after=${head}`)).status).toBe(500);
	});
	it('without after, starts at the oldest', async () => {
		const t = await king();
		expect((await (await t.call('events', '/events')).json()).events[0].kind).toBe('filed');
	});
});

describe('reads', () => {
	it('list and show carry the repository and the author\'s email', async () => {
		const t = await king();
		const { requests } = await (await t.call('list', '/requests')).json();
		expect(requests[0]).toMatchObject({ id: t.h.id, repo: 'acme/site', author: ADMIN.email, brand: null });
		const shown = await (await t.call('show', `/requests/${t.h.id}`)).json();
		expect(shown.request.body).toBe('b');
		expect(shown.events.filter((e: { king: boolean }) => e.king)).toHaveLength(2);
		expect((await t.call('show', '/requests/nope', {}, 'nope')).status).toBe(404);
	});
	it('repos answers the map', async () => {
		const t = await king();
		expect(await (await t.call('repos', '/repos')).json()).toEqual(REPOS);
	});
	it('a bad repository name fails at start-up', async () => {
		await expect(king({}, { repos: { site: 'not a repo' } })).rejects.toThrow();
	});
});

describe('S2: the commit the bar names', () => {
	it('must be 7 to 40 hex characters to match', () => {
		expect(commitMatches(SHA.slice(0, 7), SHA)).toBe(true);
		expect(commitMatches(SHA, SHA)).toBe(true);
		expect(commitMatches(SHA.slice(0, 6), SHA)).toBe(false);
		expect(commitMatches('a', SHA)).toBe(false);
		expect(commitMatches('', SHA)).toBe(false);
		expect(commitMatches(SHA + 'a', SHA)).toBe(false);
		expect(commitMatches('zzzzzzz', 'zzzzzzz' + SHA.slice(7))).toBe(false);
		expect(commitMatches(B.slice(0, 7), SHA)).toBe(false);
	});
});
