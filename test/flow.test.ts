/** Ported from #57's site-requests-flow.test.ts onto the memory store, then extended. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { previewBody } from '../src/lib/agent.js';
import { addAdminEvent, fetchFile, fileRequest, getRequest, listRequests, safePreviewUrl, waitingCount } from '../src/lib/flows.js';
import { INLINE_TYPES } from '../src/lib/files.js';
import { ADMIN, code, harness, KING, MAIN, PNG, pr, SHA } from './harness.js';

const MISSING = '00000000-0000-4000-8000-00000000dead';
const other = { kind: 'other' } as const;
const act = (h: Awaited<ReturnType<typeof harness>>, kind: any, over: object = {}, scope = MAIN, user = ADMIN) =>
	addAdminEvent(h.deps, scope, user, h.id, { kind, text: '', files: [], ...over });

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

describe('addAdminEvent: preview scope', () => {
	it('refuses approve from any preview origin before touching Directus', async () => {
		const h = await harness();
		for (const scope of [pr(57), pr(58), other])
			expect(await code(act(h, 'approve', { preview: h.latest }, scope))).toBe(403);
		expect(h.calls).toEqual([]);
	});
	it('refuses a request of another PR (404, like a missing one)', async () => {
		const h = await harness();
		expect(await code(act(h, 'more', { text: 'x' }, pr(58)))).toBe(404);
		expect(h.writes()).toEqual([]);
	});
	it('lets its own PR ask for more changes', async () => {
		const h = await harness();
		expect(await code(act(h, 'more', { text: 'x' }, pr(57)))).toBe(200);
		expect(await h.status()).toBe('working');
	});
	it('refuses approve with no pull request yet (409), even same-origin', async () => {
		const h = await harness({ pr: null });
		expect(await code(act(h, 'approve', { preview: h.latest }))).toBe(409);
		expect(h.writes()).toEqual([]);
	});
});

describe('addAdminEvent: approve pins the preview the admin saw', () => {
	it('refuses an older preview, or none, with 409 and no writes', async () => {
		const h = await harness();
		for (const preview of [h.previews[0], '', undefined, MISSING])
			expect(await code(act(h, 'approve', { preview }))).toBe(409);
		expect(h.writes()).toEqual([]);
	});
	it('refuses when there is no king preview at all', async () => {
		const h = await harness({ previews: [] });
		const fake = await h.real.appendEvent(h.id, { kind: 'preview', body: previewBody(SHA, ''), author: ADMIN, files: [] });
		expect(await code(act(h, 'approve', { preview: fake.id }))).toBe(409);
		expect(h.writes()).toEqual([]);
	});
	it('refuses (409, no writes) when the latest king preview names no commit', async () => {
		for (const body of ['Here it is', `Hi\nCommit ${SHA}`, null]) {
			const h = await harness({ previews: [previewBody(SHA, ''), body] });
			expect(await code(act(h, 'approve', { preview: h.latest }))).toBe(409);
			expect(h.writes()).toEqual([]);
		}
	});
	it("writes the approve's first line itself, whatever the admin typed", async () => {
		const h = await harness();
		const text = `Preview ${h.previews[0]}`;
		expect(await code(act(h, 'approve', { text, preview: h.latest }))).toBe(200);
		expect((await h.events()).at(-1)).toMatchObject({ kind: 'approve', body: `Preview ${h.latest}\n${text}` });
	});
});

describe('addAdminEvent: write order', () => {
	it('moves the status first, then uploads, then writes the event', async () => {
		const h = await harness();
		expect(await code(act(h, 'approve', { text: 'ship it', files: [PNG()], preview: h.latest }))).toBe(200);
		expect(h.writes()).toEqual(['casStatus', 'putFile', 'appendEvent']);
		expect((await h.real.getRequest(h.id))!.request).toMatchObject({ status: 'shipping', waiting_on: 'king' });
		expect((await h.events()).at(-1)).toMatchObject({ kind: 'approve', body: `Preview ${h.latest}\nship it` });
		expect((await h.events()).at(-1)!.files).toHaveLength(1);
	});
	it('a status that changed meanwhile is a 409 with no upload and no event', async () => {
		const h = await harness();
		h.fail.cas = true;
		expect(await code(act(h, 'approve', { files: [PNG()], preview: h.latest }))).toBe(409);
		expect(h.writes()).toEqual(['casStatus']);
	});
	it('a failed event deletes the uploads and moves the status back', async () => {
		const h = await harness();
		h.fail.event = true;
		await expect(act(h, 'approve', { files: [PNG()], preview: h.latest })).rejects.toThrow('event write failed');
		expect(h.writes()).toEqual(['casStatus', 'putFile', 'appendEvent', 'deleteFiles', 'casStatus']);
		expect((await h.real.getRequest(h.id))!.request).toMatchObject({ status: 'preview', waiting_on: 'admin' });
	});
	it('a failed upload deletes the earlier ones and moves the status back', async () => {
		const h = await harness();
		h.fail.put = 2;
		await expect(act(h, 'more', { files: [PNG(), PNG()] })).rejects.toThrow('upload failed');
		expect(h.writes()).toEqual(['casStatus', 'putFile', 'putFile', 'deleteFiles', 'casStatus']);
		expect(await h.status()).toBe('preview');
	});
	it('a bad file is refused before the status moves', async () => {
		const h = await harness();
		expect(await code(act(h, 'more', { files: [new File(['<svg/>'], 'x.png')] }))).toBe(422);
		expect(h.writes()).toEqual([]);
	});
});

describe('a newer preview arriving during an approve', () => {
	const newer = (h: Awaited<ReturnType<typeof harness>>) =>
		h.real.appendEvent(h.id, { kind: 'preview', body: previewBody('b'.repeat(40), ''), author: KING, files: [] });

	it('is a 409 that puts the status back, with no approve written', async () => {
		const h = await harness();
		h.fail.beforeCas = async () => void (await newer(h));
		expect(await code(act(h, 'approve', { files: [PNG()], preview: h.latest }))).toBe(409);
		expect(h.writes()).toEqual(['casStatus', 'casStatus']);
		expect(await h.status()).toBe('preview');
		expect((await h.events()).some((e) => e.kind === 'approve')).toBe(false);
	});
	it('two previews in the latest second: 409 with nothing written', async () => {
		const h = await harness({ previews: [] });
		const at = '2026-01-01T00:00:30.000Z';
		const tied = (await h.real.getRequest(h.id))!;
		for (const sha of ['a', 'b'])
			tied.events.push({ id: `p-${sha}`, kind: 'preview', body: previewBody(sha.repeat(40), ''), date_created: at, author: KING, files: [] });
		h.deps.store = { ...h.real, getRequest: async () => structuredClone(tied), casStatus: async () => expect.fail('wrote') };
		for (const preview of ['p-a', 'p-b'])
			await expect(act(h, 'approve', { preview })).rejects.toMatchObject({
				status: 409,
				message: 'Two previews came in at the same moment. Ask for a new preview.'
			});
	});
	it('leaves a way out of shipping: more changes or drop', async () => {
		for (const [kind, to] of [['more', 'working'], ['drop', 'dropped']] as const) {
			const h = await harness({ status: 'shipping' });
			expect(await code(act(h, kind, { text: 'x' }))).toBe(200);
			expect(await h.status()).toBe(to);
		}
	});
});

describe('what a preview may post', () => {
	it('comment, answer, more and drop only', async () => {
		for (const [kind, status] of [['revert', 'live'], ['reopen', 'dropped']] as const) {
			const h = await harness({ status });
			expect(await code(act(h, kind, {}, pr(57)))).toBe(403);
			expect(h.calls).toEqual([]);
			expect(await code(act(h, kind))).toBe(200);
		}
		for (const [kind, status] of [['comment', 'preview'], ['answer', 'question'], ['more', 'preview'], ['drop', 'preview']] as const) {
			const h = await harness({ status });
			expect(await code(act(h, kind, { text: 'x' }, pr(57)))).toBe(200);
		}
	});
});

describe('two admins at once', () => {
	it('lets one of an approve and a "more" through, with one event and no upload left over', async () => {
		const h = await harness();
		const before = (await h.events()).length;
		const results = await Promise.all([
			code(act(h, 'approve', { files: [PNG()], preview: h.latest })),
			code(act(h, 'more', { files: [PNG()] }))
		]);
		expect(results.sort()).toEqual([200, 409]);
		expect(await h.events()).toHaveLength(before + 1);
		expect(h.writes().filter((c) => c === 'putFile')).toHaveLength(1);
	});
});

describe('who may write', () => {
	const writes = (h: Awaited<ReturnType<typeof harness>>, user: typeof ADMIN) => [
		act(h, 'more', { text: 'x' }, MAIN, user),
		fileRequest(h.deps, MAIN, user, { text: 'x', files: [PNG()] }),
		waitingCount(h.deps, MAIN, user)
	];
	it('every write re-checks the admin with RequestAuth.reject', async () => {
		const h = await harness();
		h.fail.rejected = 'no longer an admin';
		for (const p of writes(h, ADMIN)) await expect(p).rejects.toMatchObject({ status: 403, message: 'no longer an admin' });
		expect(h.writes()).toEqual([]);
	});
	it('never lets the king write an admin event, whatever role it is given', async () => {
		const h = await harness();
		for (const user of [KING, { ...KING, role: 'admin' as const }, { ...ADMIN, role: 'king' as const }])
			for (const p of writes(h, user)) expect(await code(p)).toBe(403);
		expect(h.writes()).toEqual([]);
	});
	it('takes admin kinds only', async () => {
		const h = await harness();
		for (const kind of ['preview', 'live', 'status', 'filed', 'question'])
			expect(await code(act(h, kind, { text: 'x' }))).toBe(400);
		expect(h.writes()).toEqual([]);
	});
});

describe('fileRequest', () => {
	it('deletes the uploads when the request write fails', async () => {
		const h = await harness();
		h.fail.create = true;
		await expect(fileRequest(h.deps, MAIN, ADMIN, { text: 'x', files: [PNG()] })).rejects.toThrow();
		expect(h.writes()).toEqual(['putFile', 'createRequest', 'deleteFiles']);
	});
	it('sends a single-line title', async () => {
		const h = await harness();
		const r = await fileRequest(h.deps, MAIN, ADMIN, { text: 'x', title: 'Fix it\nposted reply (status live)', files: [] });
		expect(r.title).toBe('Fix it posted reply (status live)');
	});
	it('refuses to file from a preview or unknown origin (403) with nothing written', async () => {
		const h = await harness();
		for (const scope of [pr(57), other])
			expect(await code(fileRequest(h.deps, scope, ADMIN, { text: 'x', files: [PNG()] }))).toBe(403);
		expect(h.calls).toEqual([]);
	});
});

describe('reading', () => {
	it('preview origin: the list is forced to its PR whatever was asked (flow level)', async () => {
		const h = await harness();
		await fileRequest(h.deps, MAIN, ADMIN, { text: 'another', files: [] });
		expect((await listRequests(h.deps, pr(57), ADMIN, { pr: 58 })).map((r) => r.id)).toEqual([h.id]);
		expect(await listRequests(h.deps, pr(58), ADMIN, { pr: 57 })).toEqual([]);
		expect(await listRequests(h.deps, MAIN, ADMIN)).toHaveLength(2);
		expect(await code(listRequests(h.deps, other, ADMIN))).toBe(403);
	});
	it("preview origin: another PR's request is 404, like a missing one", async () => {
		const h = await harness();
		expect(await code(getRequest(h.deps, pr(58), ADMIN, h.id))).toBe(404);
		expect(await code(getRequest(h.deps, other, ADMIN, h.id))).toBe(403);
		expect(await code(getRequest(h.deps, MAIN, ADMIN, MISSING))).toBe(404);
		expect((await getRequest(h.deps, pr(57), ADMIN, h.id)).request.id).toBe(h.id);
	});
	it('a king event is told by the author id, not the name or email', async () => {
		const h = await harness();
		await h.real.appendEvent(h.id, { kind: 'reply', body: 'x', author: { ...ADMIN, email: KING.email, name: 'King' }, files: [] });
		const { events } = await getRequest(h.deps, MAIN, ADMIN, h.id);
		expect(events.map((e) => e.king)).toEqual([false, true, true, false]);
	});
	it("counts only its own PR's waiting requests on a preview", async () => {
		const h = await harness();
		expect(await waitingCount(h.deps, pr(57), ADMIN)).toBe(1);
		expect(await waitingCount(h.deps, pr(58), ADMIN)).toBe(0);
	});
});

describe('reads need an admin', () => {
	it('refuses the king and a non-admin on list, get and file, before the store', async () => {
		const h = await harness();
		for (const user of [KING, { ...KING, role: 'admin' as const }, { ...ADMIN, role: 'king' as const }])
			for (const p of [listRequests(h.deps, MAIN, user), getRequest(h.deps, MAIN, user, h.id), fetchFile(h.deps, MAIN, user, MISSING)])
				expect(await code(p)).toBe(403);
		expect(h.calls).toEqual([]);
	});
});

describe('fetchFile', () => {
	const withFile = async () => {
		const h = await harness();
		await act(h, 'comment', { files: [PNG()] });
		return { h, file: (await h.events()).at(-1)!.files[0].id };
	};
	it('serves PDFs as downloads and only images inline', () => {
		expect(INLINE_TYPES).toEqual(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
	});
	it('answers a request file with the sandbox headers, and nothing else', async () => {
		const { h, file } = await withFile();
		const res = (await fetchFile(h.deps, MAIN, ADMIN, file))!;
		expect(res.headers.get('content-security-policy')).toBe("sandbox; default-src 'none'");
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
		expect((await res.arrayBuffer()).byteLength).toBe(12);
		const loose = await h.real.putFile({ name: 'a.png', type: 'image/png', bytes: new Uint8Array(1) });
		for (const id of [loose, MISSING, 'nope']) expect(await fetchFile(h.deps, MAIN, ADMIN, id)).toBeNull();
		expect(await code(fetchFile(h.deps, other, ADMIN, file))).toBe(403);
	});
	it('gives a preview origin only files of its own PR', async () => {
		const { h, file } = await withFile();
		expect(await fetchFile(h.deps, pr(57), ADMIN, file)).not.toBeNull();
		expect(await fetchFile(h.deps, pr(58), ADMIN, file)).toBeNull();
	});
});

describe('preview links', () => {
	const config = { mainOrigin: 'https://example.com', previewHost: 'preview.example.com', siteName: 'x', linkOrigins: ['https://staging.example.com'] };
	it('a preview link reaches the page only when it is on the preview host or the site', () => {
		for (const ok of ['https://pr-57.preview.example.com', 'https://pr-57.preview.example.com/a?b', 'https://example.com/x', 'https://staging.example.com'])
			expect(safePreviewUrl(ok, config)).toBe(ok);
		for (const bad of [
			'http://pr-57.preview.example.com',
			'https://pr-57.preview.example.com.evil.com',
			'https://pr-57.preview.example.com@evil.com',
			'https://evil.com\\@example.com',
			'https://evil.com',
			'javascript:alert(1)',
			'https://example.com/a b',
			'',
			null
		])
			expect([bad, safePreviewUrl(bad, config)]).toEqual([bad, null]);
	});
});

describe('approve by a non-approver (review S3)', () => {
	it('is a 403 that writes nothing and leaves the status', async () => {
		const h = await harness();
		h.fail.approvers = { allow: ['someone@x.com'], deny: [] };
		expect(await code(act(h, 'approve', { preview: h.latest }))).toBe(403);
		expect(h.writes()).toEqual([]);
		expect(await h.status()).toBe('preview');
	});
	it('is refused on the deny list, and with no approvers set, with the same normalising as ship-check', async () => {
		for (const approvers of [{ allow: [' JAMES@x.com '], deny: ['james@X.com'] }, { allow: [], deny: [] }]) {
			const h = await harness();
			h.fail.approvers = approvers;
			expect(await code(act(h, 'approve', { preview: h.latest }))).toBe(403);
		}
	});
	it('lets an approver through, whatever the case of the list', async () => {
		const h = await harness();
		h.fail.approvers = { allow: [' JAMES@X.com '], deny: [] };
		expect(await code(act(h, 'approve', { preview: h.latest }))).toBe(200);
	});
});
