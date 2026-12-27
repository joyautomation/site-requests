import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addFiles } from '../src/lib/svelte/ui.js';
import { MAX_REMOTE_TOTAL, remoteTotalNote } from '../src/lib/shared.js';

const REMOTE_TOTAL_NOTE = remoteTotalNote('example.com');

const png = (size: number, name = 'a.png') => new File([new Uint8Array(size)], name, { type: 'image/png' });

describe('addFiles with a total cap (the preview bar)', () => {
	const cap = { max: MAX_REMOTE_TOTAL, note: REMOTE_TOTAL_NOTE };
	it('stops at 15 MB in all and says why', () => {
		const four = 4 * 1048576;
		const r = addFiles([], [png(four), png(four), png(four), png(four, 'd.png')], cap);
		expect(r.files.length).toBe(3);
		expect(r.errors).toEqual([REMOTE_TOTAL_NOTE]);
		expect(REMOTE_TOTAL_NOTE).toContain('15 MB');
	});
	it('counts the files already attached', () => {
		expect(addFiles([png(MAX_REMOTE_TOTAL - 10)], [png(11)], cap).files.length).toBe(1);
		expect(addFiles([png(MAX_REMOTE_TOTAL - 10)], [png(10)], cap).files.length).toBe(2);
	});
	it('has no total cap on the main site', () => {
		const four = 4 * 1048576;
		expect(addFiles([], [png(four), png(four), png(four), png(four)]).files.length).toBe(4);
	});
});

describe("the preview bar never uses the preview's own /admin (it answers 404 there)", () => {
	afterEach(() => vi.unstubAllGlobals());
	it('sends every API call to the main site with the cookies', async () => {
		const urls: [string, RequestCredentials | undefined][] = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (u: string, init?: RequestInit) => {
				urls.push([u, init?.credentials]);
				return new Response(JSON.stringify({ ok: true, requests: [] }), { headers: { 'content-type': 'application/json' } });
			})
		);
		const api = await import('../src/lib/svelte/api.js');
		api.setApiBase('https://example.com');
		await api.getSession();
		await api.requestForPr(57);
		await api.postEventJson('id-1', 'more', 'x');
		expect(urls.length).toBe(3);
		for (const [u, cred] of urls) {
			expect(u.startsWith('https://example.com/admin/api/')).toBe(true);
			expect(cred).toBe('include');
		}
	});
	it('links and calls only through MAIN in its source', () => {
		const src = readFileSync(new URL('../src/lib/svelte/PreviewBar.svelte', import.meta.url), 'utf8');
		expect(src).toContain('setApiBase(mainOrigin);');
		// No relative /admin link or fetch: every one goes through {mainOrigin}.
		expect(src.match(/(?:href=|fetch\()\s*["'`{]*\/admin/g) ?? []).toEqual([]);
		expect(src.match(/href=[^>]*\/admin\/requests[^>]*/g)!.every((h) => h.includes('{mainOrigin}'))).toBe(true);
		expect(src).not.toMatch(/fileUrl|fetch\(/);
	});
});

describe('request text stays text', () => {
	it('no component renders raw HTML', () => {
		const dir = new URL('../src/lib/svelte/', import.meta.url);
		const files = readdirSync(dir).filter((f) => f.endsWith('.svelte'));
		expect(files.length).toBeGreaterThan(5);
		for (const f of files) expect([f, /\{@html|innerHTML/.test(readFileSync(new URL(f, dir), 'utf8'))]).toEqual([f, false]);
	});
});

describe('the request page after a refused action (review S1, S2)', () => {
	const src = readFileSync(new URL('../src/lib/svelte/RequestDetail.svelte', import.meta.url), 'utf8');
	it('keeps a refusal on screen: the reload after a failed act does not clear the error', () => {
		expect(src).toMatch(/catch \(e\) \{[^}]*await load\(true\)/s);
		expect(src).toMatch(/if \(!keepError\) error = ''/);
	});
	it('refuses approve when the commit the bar sent is not the latest preview', () => {
		expect(src).toMatch(/kind === 'approve' && stale/);
	});
	it('names the preview in the approve confirm line', () => {
		expect(src).toContain('commit ${latestCommit.slice(0, 7)}, to production?');
	});
	it('the bar sends the commit on its Send to production link', () => {
		const bar = readFileSync(new URL('../src/lib/svelte/PreviewBar.svelte', import.meta.url), 'utf8');
		expect(bar).toContain('?commit=${encodeURIComponent(commit)}');
	});
});
