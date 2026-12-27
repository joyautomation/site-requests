export class ApiError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}
// On a preview host the bar calls the main site cross-origin with the admin's cookies.
let base = '';
export const setApiBase = (b) => (base = b);
async function call(path, init) {
    const res = await fetch(base + path, base ? { ...init, credentials: 'include' } : init);
    const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    if (!res.ok || json.ok === false) {
        throw new ApiError(json.error ?? `HTTP ${res.status}`, res.status);
    }
    return json;
}
export const getSession = () => call('/admin/api/session');
export const listRequests = (openOnly = false) => call(`/admin/api/requests${openOnly ? '?open=1' : ''}`).then((r) => r.requests);
export const requestForPr = (pr) => call(`/admin/api/requests?pr=${pr}`).then((r) => r.requests[0] ?? null);
export const getRequest = (id) => call(`/admin/api/requests/${encodeURIComponent(id)}`);
export const fileRequest = (f) => call('/admin/api/requests', { method: 'POST', body: f });
const toBase64 = (f) => new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] ?? '');
    r.onerror = () => no(r.error);
    r.readAsDataURL(f);
});
/** JSON post, the only kind a cross-origin preview may send (needs a preflight). */
export const postEventJson = async (id, kind, text, files = []) => call(`/admin/api/requests/${encodeURIComponent(id)}/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
        kind,
        text,
        files: await Promise.all(files.map(async (f) => ({ name: f.name || 'pasted', data: await toBase64(f) })))
    })
});
/** `preview`: with approve, the id of the king's latest preview event the page showed. */
export const postEvent = (id, kind, text, files = [], preview) => {
    const f = new FormData();
    f.set('kind', kind);
    if (preview)
        f.set('preview', preview);
    if (text.trim())
        f.set('text', text);
    for (const x of files)
        f.append('file', x, x.name || 'pasted');
    return call(`/admin/api/requests/${encodeURIComponent(id)}/events`, {
        method: 'POST',
        body: f
    });
};
export const fileUrl = (id) => `/admin/api/files/${id}`;
