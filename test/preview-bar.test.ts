import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addFiles } from './ui';
import { MAX_REMOTE_TOTAL, REMOTE_TOTAL_NOTE } from '$lib/site-requests/shared';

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
		vi.stubGlobal('localStorage', { getItem: () => null });
		vi.stubGlobal(
			'fetch',
			vi.fn(async (u: string, init?: RequestInit) => {
				urls.push([u, init?.credentials]);
				return new Response(JSON.stringify({ ok: true, requests: [] }), { headers: { 'content-type': 'application/json' } });
			})
		);
		const api = await import('./api');
		api.setApiBase('https://joyautomation.com');
		await api.getSession();
		await api.requestForPr(57);
		await api.postEventJson('id-1', 'more', 'x');
		expect(urls.length).toBe(3);
		for (const [u, cred] of urls) {
			expect(u.startsWith('https://joyautomation.com/admin/api/')).toBe(true);
			expect(cred).toBe('include');
		}
	});
	it('links and calls only through MAIN in its source', () => {
		const src = readFileSync(new URL('./PreviewBar.svelte', import.meta.url), 'utf8');
		expect(src).toContain("const MAIN = 'https://joyautomation.com';");
		expect(src).toMatch(/setApiBase\(import\.meta\.env\.DEV && location\.hostname === 'localhost' \? '' : MAIN\)/);
		// No relative /admin link or fetch: every one goes through {MAIN}.
		expect(src.match(/["'`]\/admin/g) ?? []).toEqual([]);
		expect(src).not.toMatch(/fileUrl|fetch\(/);
	});
});
