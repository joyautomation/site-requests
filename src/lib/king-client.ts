/**
 * The king's client: the king routes (createKingApi) over HTTP with the king token.
 * The same code runs against any site that mounts them, whatever its store.
 * Fetch only, so it runs in Node, Deno or a test without a network.
 */
import type { KingDetail, KingFeed, KingPost, KingSummary, Repos, ShipAnswer } from './king.js';
import { KING_BASE } from './paths.js';
import type { Status } from './shared.js';

export class KingApiError extends Error {
	constructor(
		public status: number,
		message: string
	) {
		super(message);
		this.name = 'KingApiError';
	}
}

/** A token goes in a header: one run of printable ASCII, no spaces or newlines. */
export const KING_TOKEN_CHARS = /^[\x21-\x7e]+$/;

export type KingClientOptions = {
	/** The site's origin, e.g. `https://example.com`. */
	baseUrl: string;
	token: string;
	fetch?: typeof fetch;
};

export function createKingClient({ baseUrl, token, fetch: f = fetch }: KingClientOptions) {
	const base = new URL(baseUrl).origin + KING_BASE;
	if (!token) throw new Error('createKingClient: no token');
	// Fixed text: the token must never reach a message (fetch would quote it, whole, in its header error).
	if (!KING_TOKEN_CHARS.test(token)) throw new Error('createKingClient: the token is not one line of printable ASCII');
	const auth = { authorization: `Bearer ${token}` };

	async function call(path: string, init: { method?: string; json?: unknown; signal?: AbortSignal } = {}): Promise<Response> {
		const res = await f(base + path, {
			method: init.method ?? 'GET',
			headers: init.json === undefined ? auth : { ...auth, 'content-type': 'application/json' },
			body: init.json === undefined ? undefined : JSON.stringify(init.json),
			signal: init.signal,
			redirect: 'error'
		});
		if (!res.ok) {
			let message = `${res.status}`;
			try {
				const j = await res.json();
				if (typeof j?.error === 'string') message = j.error;
			} catch {
				// not JSON: keep the status
			}
			throw new KingApiError(res.status, message);
		}
		return res;
	}
	const json = async <T>(path: string, init?: Parameters<typeof call>[1]) => (await (await call(path, init)).json()) as T;
	const id = (s: string) => encodeURIComponent(s);

	return {
		list: async (all = false) => (await json<{ requests: KingSummary[] }>(`/requests${all ? '?all=1' : ''}`)).requests,
		show: (requestId: string) => json<KingDetail>(`/requests/${id(requestId)}`),
		file: async (fileId: string) => {
			const res = await call(`/files/${id(fileId)}`);
			return { type: res.headers.get('content-type') ?? '', bytes: new Uint8Array(await res.arrayBuffer()) };
		},
		post: (requestId: string, input: KingPost) =>
			json<{ ok: true; status: Status }>(`/requests/${id(requestId)}/events`, { method: 'POST', json: input }),
		/** The dry run: claims nothing. */
		shipCheck: (requestId: string) => json<ShipAnswer>(`/requests/${id(requestId)}/ship`),
		/** Claims the request (shipping -> merging) when `head`, the PR head now, is the approved commit. */
		ship: (requestId: string, head: string) =>
			json<ShipAnswer>(`/requests/${id(requestId)}/ship`, { method: 'POST', json: { sha: head } }),
		release: (requestId: string, reason: string) =>
			json<{ ok: true; status: Status }>(`/requests/${id(requestId)}/release`, { method: 'POST', json: { reason } }),
		head: async () => (await json<KingFeed>('/events?head=1')).cursor,
		events: (after: string, wait: number, signal?: AbortSignal) =>
			json<KingFeed>(`/events?after=${encodeURIComponent(after)}&wait=${wait}`, { signal }),
		repos: () => json<Repos>('/repos')
	};
}

export type KingClient = ReturnType<typeof createKingClient>;
