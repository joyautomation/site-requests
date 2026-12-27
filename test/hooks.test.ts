/** Ported from #57's hooks, body-limit, no-frame and preview-cors tests. */
import { describe, expect, it } from 'vitest';
import { addNoFrame, bodyTooLarge, corsOrigin, createHook, MAX_OTHER_BODY, type HookConfig } from '../src/lib/hook.js';
import { isAdminPath, isRequestsApi } from '../src/lib/paths.js';

const config = { mainOrigin: 'https://example.com', previewHost: 'preview.example.com' };
const PREVIEW = 'https://pr-56.preview.example.com';
const h = (o: Record<string, string>) => new Headers(o);

async function run(method: string, path: string, headers: Record<string, string> = {}, over: Partial<HookConfig> = {}, route?: string) {
	let resolved = false;
	const url = new URL(`https://example.com${path}`);
	const res = await createHook({ ...config, isPreview: false, ...over })({
		event: { url, request: new Request(url, { method, headers }), route: route ? { id: route } : undefined },
		resolve: async () => {
			resolved = true;
			return new Response('ok');
		}
	});
	return { status: res.status, resolved, headers: res.headers };
}

describe('hooks on a preview', () => {
	const on = { isPreview: true };
	it('answers 404 for every /admin page and API, before any route runs', async () => {
		for (const [m, p] of [
			['GET', '/admin'],
			['GET', '/admin/login'],
			['POST', '/admin/login'],
			['GET', '/admin/requests/abc'],
			['GET', '/admin/api/session'],
			['POST', '/admin/api/requests'],
			['OPTIONS', '/admin/api/requests'],
			['GET', '/%61dmin/api/session']
		]) {
			const r = await run(m, p, {}, on);
			expect([m, p, r.status, r.resolved]).toEqual([m, p, 404, false]);
			expect(r.headers.get('x-robots-tag')).toBe('noindex, nofollow');
		}
	});
	it('serves the rest of the site', async () => {
		const r = await run('GET', '/services', {}, on);
		expect([r.status, r.resolved]).toEqual([200, true]);
	});
	it('marks a thrown redirect noindex too', async () => {
		const url = new URL('https://example.com/shop');
		const res = await createHook({ ...config, isPreview: true })({
			event: { url, request: new Request(url) },
			resolve: () => {
				throw { status: 307, location: '/elsewhere' };
			}
		});
		expect([res.status, res.headers.get('location'), res.headers.get('x-robots-tag')]).toEqual([307, '/elsewhere', 'noindex, nofollow']);
	});
});

describe('hooks: the route SvelteKit matched counts too', () => {
	it('shuts and shields an admin route whatever the path looks like', async () => {
		for (const route of ['/admin/login', '/(app)/admin/requests/[id]', '/admin/(auth)/x']) {
			expect(await run('GET', '/looks-public', {}, { isPreview: true }, route)).toMatchObject({ status: 404, resolved: false });
			expect((await run('GET', '/looks-public', {}, {}, route)).headers.get('x-frame-options')).toBe('DENY');
		}
	});
	it("gives no CORS when the matched route is not the package's", async () => {
		const over = { origin: PREVIEW };
		const cors = async (route: string) => (await run('GET', '/admin/api/session', over, {}, route)).headers.get('access-control-allow-origin');
		expect(await cors('/admin/api/session')).toBe(PREVIEW);
		expect(await cors('/(app)/admin/api/requests/[id]')).toBe(PREVIEW);
		expect(await cors('/admin/api/[...rest]')).toBeNull();
	});
});

describe('hooks: body size', () => {
	for (const isPreview of [false, true])
		it(`answers 413 to a big or chunked body outside the requests API${isPreview ? ' (preview)' : ''}`, async () => {
			const big = { 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(2 * 1048576) };
			expect(await run('POST', '/contact', big, { isPreview })).toMatchObject({ status: 413, resolved: false });
			expect(await run('POST', '/contact', { 'transfer-encoding': 'chunked' }, { isPreview })).toMatchObject({ status: 413, resolved: false });
			expect(await run('POST', '/api/shop/refresh', {}, { isPreview })).toMatchObject({ status: 200, resolved: true });
			expect(await run('POST', '/contact', { 'content-length': '2000' }, { isPreview })).toMatchObject({ status: 200, resolved: true });
		});
	it('lets the requests API take a big body on the main site', async () => {
		const r = await run('POST', '/admin/api/requests', { 'content-length': String(30 * 1048576) });
		expect([r.status, r.resolved]).toEqual([200, true]);
	});
	it("lets a site's own listed upload routes through, and no others", async () => {
		const big = { 'content-length': String(2 * 1048576) };
		const over = { allowLargeBody: (p: string) => /^\/upload\/\d+$/.test(p) };
		for (const p of ['/upload/7', '/%75pload/7']) expect((await run('POST', p, big, over)).status).toBe(200);
		for (const p of ['/upload/x', '/upload']) expect((await run('POST', p, big, over)).status).toBe(413);
	});
});

describe('bodyTooLarge', () => {
	it('refuses a declared body over 1 MB anywhere but the requests API', () => {
		for (const m of ['POST', 'PUT', 'PATCH', 'DELETE'])
			for (const p of ['/contact', '/shop/cart', '/newsletter', '/api/stripe/webhook', '/admin/login', '/admin/api/files/x', '/admin/api/session']) {
				expect(bodyTooLarge(m, p, h({ 'content-length': String(MAX_OTHER_BODY + 1) }))).toBe(true);
				expect(bodyTooLarge(m, p, h({ 'content-length': String(MAX_OTHER_BODY) }))).toBe(false);
			}
	});
	it('refuses a chunked body (no length) and a length that is not a number', () => {
		expect(bodyTooLarge('POST', '/contact', h({ 'transfer-encoding': 'chunked' }))).toBe(true);
		for (const len of ['abc', '-1', '1.5', '', '1e9']) expect(bodyTooLarge('POST', '/contact', h({ 'content-length': len }))).toBe(true);
	});
	it("passes a POST with no body at all (the shop-refresh CronJob's bare curl -X POST)", () => {
		expect(bodyTooLarge('POST', '/api/shop/refresh', h({ 'user-agent': 'curl/8.10.1', accept: '*/*' }))).toBe(false);
	});
	it('leaves the requests API to its own caps, chunked included', () => {
		for (const p of ['/admin/api/requests', '/admin/api/requests/abc/events', '/%61dmin/api/requests']) {
			expect(isRequestsApi(p)).toBe(true);
			expect(bodyTooLarge('POST', p, h({ 'content-length': String(30 * 1048576) }))).toBe(false);
			expect(bodyTooLarge('POST', p, h({ 'transfer-encoding': 'chunked' }))).toBe(false);
		}
		for (const p of ['/admin/api/requestsx', '/admin/api/files/abc', '/admin/requests']) expect(isRequestsApi(p)).toBe(false);
	});
	it('never looks at reads', () => {
		for (const m of ['GET', 'HEAD', 'OPTIONS']) expect(bodyTooLarge(m, '/contact', h({ 'transfer-encoding': 'chunked' }))).toBe(false);
	});
});

describe('isAdminPath', () => {
	it('matches /admin and everything under it, pages and API', () => {
		for (const p of ['/admin', '/admin/', '/admin/login', '/admin/requests/abc', '/admin/api/files/x']) expect(isAdminPath(p)).toBe(true);
	});
	it('decodes the path the way SvelteKit does before matching routes', () => {
		for (const p of ['/%61dmin', '/%61dmin/login', '/adm%69n/api/requests']) expect(isAdminPath(p)).toBe(true);
		for (const p of ['/admin%2Fx', '/%2561dmin', '/%E0%A4%A']) expect(isAdminPath(p)).toBe(false);
	});
	it('leaves other paths alone, look-alikes included', () => {
		for (const p of ['/', '/administer', '/admins', '/shop/admin', '/api/admin']) expect(isAdminPath(p)).toBe(false);
	});
});

describe('addNoFrame', () => {
	it('forbids framing and keeps a CSP already there', () => {
		const a = new Headers({ 'content-security-policy': "sandbox; default-src 'none'" });
		addNoFrame(a);
		expect(a.get('x-frame-options')).toBe('DENY');
		expect(a.get('content-security-policy')).toBe("sandbox; default-src 'none', frame-ancestors 'none'");
		const bare = new Headers();
		addNoFrame(bare);
		expect(bare.get('content-security-policy')).toBe("frame-ancestors 'none'");
	});
	it('is on every admin answer, refusals included, and on nothing else', async () => {
		for (const [m, p, hd] of [
			['GET', '/admin/requests', {}],
			['GET', '/admin/api/files/x', {}],
			['POST', '/admin/login', { 'content-length': String(2 * 1048576) }]
		] as const)
			expect((await run(m, p, hd)).headers.get('x-frame-options')).toBe('DENY');
		expect((await run('GET', '/services')).headers.get('x-frame-options')).toBeNull();
	});
});

describe('CORS on a real answer', () => {
	it('names the preview, allows its cookies and varies by Origin', async () => {
		for (const path of ['/admin/api/session', '/%61dmin/api/session']) {
			const r = await run('GET', path, { origin: PREVIEW });
			expect(r.resolved).toBe(true);
			expect([r.headers.get('access-control-allow-origin'), r.headers.get('access-control-allow-credentials'), r.headers.get('vary')]).toEqual([
				PREVIEW,
				'true',
				'Origin'
			]);
		}
	});
});

describe('corsOrigin', () => {
	const of = (path: string, origin?: string) => corsOrigin(path, h(origin ? { origin } : {}), config);
	it('allows preview origins on the admin API only', () => {
		for (const p of ['/admin/api/session', '/admin/api/requests', '/admin/api/requests/x/events', '/admin/api/files/x'])
			expect(of(p, PREVIEW)).toBe(PREVIEW);
		// Not the admin pages, and not the site's other admin APIs.
		for (const p of ['/admin/requests', '/admin/api/orders', '/admin/api', '/admin/api/sessions']) expect(of(p, PREVIEW)).toBeNull();
	});
	it('refuses look-alikes and other hosts', () => {
		for (const o of [
			'https://pr-56.preview.example.com.evil.com',
			'https://evilpr-56.preview.example.com',
			'http://pr-56.preview.example.com',
			'https://staging.example.com',
			'https://evil.com',
			'http://localhost:5173',
			'null'
		])
			expect(of('/admin/api/session', o)).toBeNull();
	});
	it('needs no CORS for same-origin calls', () => {
		expect(of('/admin/api/session', 'https://example.com')).toBeNull();
		expect(of('/admin/api/session')).toBeNull();
	});
	it('answers the preflight with credentials, without reaching a route', async () => {
		const r = await run('OPTIONS', '/admin/api/requests/x/events', { origin: PREVIEW });
		expect([r.status, r.resolved]).toEqual([204, false]);
		expect(r.headers.get('access-control-allow-origin')).toBe(PREVIEW);
		expect(r.headers.get('access-control-allow-credentials')).toBe('true');
		expect(r.headers.get('x-frame-options')).toBe('DENY');
		expect((await run('OPTIONS', '/admin/api/requests', { origin: 'https://evil.com' })).headers.get('access-control-allow-origin')).toBeNull();
	});
});
