import { KING_BASE } from './paths.js';
export class KingApiError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
        this.name = 'KingApiError';
    }
}
export function createKingClient({ baseUrl, token, fetch: f = fetch }) {
    const base = new URL(baseUrl).origin + KING_BASE;
    if (!token)
        throw new Error('createKingClient: no token');
    const auth = { authorization: `Bearer ${token}` };
    async function call(path, init = {}) {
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
                if (typeof j?.error === 'string')
                    message = j.error;
            }
            catch {
                // not JSON: keep the status
            }
            throw new KingApiError(res.status, message);
        }
        return res;
    }
    const json = async (path, init) => (await (await call(path, init)).json());
    const id = (s) => encodeURIComponent(s);
    return {
        list: async (all = false) => (await json(`/requests${all ? '?all=1' : ''}`)).requests,
        show: (requestId) => json(`/requests/${id(requestId)}`),
        file: async (fileId) => {
            const res = await call(`/files/${id(fileId)}`);
            return { type: res.headers.get('content-type') ?? '', bytes: new Uint8Array(await res.arrayBuffer()) };
        },
        post: (requestId, input) => json(`/requests/${id(requestId)}/events`, { method: 'POST', json: input }),
        /** The dry run: claims nothing. */
        shipCheck: (requestId) => json(`/requests/${id(requestId)}/ship`),
        /** Claims the request (shipping -> merging) when `head`, the PR head now, is the approved commit. */
        ship: (requestId, head) => json(`/requests/${id(requestId)}/ship`, { method: 'POST', json: { sha: head } }),
        release: (requestId, reason) => json(`/requests/${id(requestId)}/release`, { method: 'POST', json: { reason } }),
        head: async () => (await json('/events?head=1')).cursor,
        events: (after, wait, signal) => json(`/events?after=${encodeURIComponent(after)}&wait=${wait}`, { signal }),
        repos: () => json('/repos')
    };
}
