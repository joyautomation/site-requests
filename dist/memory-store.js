/** A RequestStore in memory: for tests and local development. */
import { BadCursorError } from './errors.js';
const CLOSED = ['reverted', 'dropped', 'declined'];
export function memoryStore(now = () => new Date().toISOString()) {
    const requests = new Map();
    const events = new Map();
    const files = new Map();
    /** Every event in write order: a cursor is a position in it. */
    const log = [];
    /** Checks everything first, so a refused event leaves nothing behind. */
    function write(requestId, e) {
        const attached = e.files.map((id) => {
            const f = files.get(id);
            if (!f || f.requestId !== null)
                throw new Error(`file ${id} is unknown or already on an event`);
            return { id, f };
        });
        if (new Set(e.files).size !== e.files.length)
            throw new Error('a file is listed twice');
        for (const { f } of attached)
            f.requestId = requestId;
        const event = {
            id: crypto.randomUUID(),
            kind: e.kind,
            body: e.body,
            date_created: now(),
            author: { ...e.author },
            files: attached.map(({ id, f }) => ({ id, name: f.name, type: f.type }))
        };
        events.get(requestId).push(event);
        log.push({ ...event, requestId });
        return structuredClone(event);
    }
    return {
        async createRequest(r, filed) {
            const id = crypto.randomUUID();
            events.set(id, []);
            try {
                write(id, { ...filed, kind: 'filed' });
            }
            catch (e) {
                events.delete(id);
                throw e;
            }
            requests.set(id, {
                ...r,
                id,
                status: 'new',
                waiting_on: 'king',
                date_created: now(),
                date_updated: null,
                author: { ...filed.author },
                pr_number: null,
                preview_url: null
            });
            return { id };
        },
        async listRequests(q) {
            const at = (r) => r.date_updated ?? r.date_created;
            const rows = [...requests.values()]
                .reverse()
                .filter((r) => !q.open || !CLOSED.includes(r.status))
                .filter((r) => q.pr === undefined || r.pr_number === q.pr)
                .filter((r) => q.waitingOn === undefined || r.waiting_on === q.waitingOn)
                .filter((r) => q.brand === undefined || r.brand === q.brand)
                .sort((a, b) => at(b).localeCompare(at(a)))
                .slice(0, q.limit);
            return structuredClone(rows);
        },
        async getRequest(id) {
            const request = requests.get(id);
            return request ? structuredClone({ request, events: events.get(id) }) : null;
        },
        async listEvents({ after, limit }) {
            if (!Number.isInteger(limit) || limit < 1)
                throw new Error('limit must be an integer of at least 1');
            const from = after === undefined ? 0 : /^(0|[1-9]\d*)$/.test(after) ? Number(after) : NaN;
            if (!(from <= log.length))
                throw new BadCursorError();
            const page = log.slice(from, from + limit);
            return { events: structuredClone(page), cursor: String(from + page.length) };
        },
        async casStatus(id, expected, next) {
            const r = requests.get(id);
            if (!r || r.status !== expected)
                return false;
            Object.assign(r, { status: next.status, waiting_on: next.waiting_on, date_updated: now() });
            return true;
        },
        async appendEvent(requestId, e) {
            if (!requests.has(requestId))
                throw new Error(`no request ${requestId}`);
            return write(requestId, e);
        },
        async setPreview(id, p) {
            const r = requests.get(id);
            if (!r)
                throw new Error(`no request ${id}`);
            Object.assign(r, { pr_number: p.pr_number, preview_url: p.preview_url, date_updated: now() });
        },
        async putFile(f) {
            const id = crypto.randomUUID();
            files.set(id, { name: f.name, type: f.type, bytes: f.bytes.slice(), requestId: null });
            return id;
        },
        async getFile(id) {
            const f = files.get(id);
            return f?.requestId ? { name: f.name, type: f.type, bytes: f.bytes.slice(), requestId: f.requestId } : null;
        },
        async deleteFiles(ids) {
            for (const id of ids)
                if (files.get(id)?.requestId === null)
                    files.delete(id);
        },
        async waitingCount() {
            return [...requests.values()].filter((r) => r.waiting_on === 'admin').length;
        }
    };
}
