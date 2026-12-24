// Client calls to the request endpoints in docs/site-requests.md.
// In dev, a 404 (the server half has not landed yet) falls back to ./mock.
import type {
	AdminKind,
	RequestDetail,
	RequestEvent,
	RequestSummary,
	Session
} from '$lib/site-requests/shared';

export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number
	) {
		super(message);
	}
}

// On a preview host the bar calls the main site cross-origin with the admin's cookies.
let base = '';
export const setApiBase = (b: string) => (base = b);

async function call<T>(path: string, init?: RequestInit): Promise<T> {
	// Dev only: localStorage.srMock = '1' forces the mock; otherwise it stands in when the route 404s.
	const force = import.meta.env.DEV && localStorage.getItem('srMock') === '1';
	let res = force
		? new Response(null, { status: 404 })
		: await fetch(base + path, base ? { ...init, credentials: 'include' } : init);
	if (import.meta.env.DEV && res.status === 404) {
		const { mock } = await import('./mock');
		res = await mock(path, init);
	}
	const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
	if (!res.ok || json.ok === false) {
		throw new ApiError(json.error ?? `HTTP ${res.status}`, res.status);
	}
	return json as T;
}

export const getSession = () =>
	call<Session>('/admin/api/session');

export const listRequests = (openOnly = false) =>
	call<{ requests: RequestSummary[] }>(`/admin/api/requests${openOnly ? '?open=1' : ''}`).then(
		(r) => r.requests
	);

export const requestForPr = (pr: number) =>
	call<{ requests: RequestSummary[] }>(`/admin/api/requests?pr=${pr}`).then((r) => r.requests[0] ?? null);

export const getRequest = (id: string) =>
	call<{ request: RequestDetail; events: RequestEvent[] }>(`/admin/api/requests/${id}`);

export const fileRequest = (f: FormData) =>
	call<{ ok: true; id: string; title: string }>('/admin/api/requests', { method: 'POST', body: f });

const toBase64 = (f: File) =>
	new Promise<string>((ok, no) => {
		const r = new FileReader();
		r.onload = () => ok(String(r.result).split(',')[1] ?? '');
		r.onerror = () => no(r.error);
		r.readAsDataURL(f);
	});

/** JSON post, the only kind a cross-origin preview may send (needs a preflight). */
export const postEventJson = async (id: string, kind: AdminKind, text: string, files: File[] = []) =>
	call<{ ok: true; status: string }>(`/admin/api/requests/${id}/events`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			kind,
			text,
			files: await Promise.all(files.map(async (f) => ({ name: f.name || 'pasted', data: await toBase64(f) })))
		})
	});

/** `preview`: with approve, the id of the king's latest preview event the page showed. */
export const postEvent = (id: string, kind: AdminKind, text: string, files: File[] = [], preview?: string | null) => {
	const f = new FormData();
	f.set('kind', kind);
	if (preview) f.set('preview', preview);
	if (text.trim()) f.set('text', text);
	for (const x of files) f.append('file', x, x.name || 'pasted');
	return call<{ ok: true; status: string }>(`/admin/api/requests/${id}/events`, {
		method: 'POST',
		body: f
	});
};

export const fileUrl = (id: string) => `/admin/api/files/${id}`;
