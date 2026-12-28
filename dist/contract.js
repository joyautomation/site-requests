/**
 * What every RequestStore must do. An adapter's test calls
 * `runStoreContract(() => makeEmptyStore())`, against its real database.
 * `authors` must be ids the store accepts (a SQL store has foreign keys).
 */
import { describe, expect, it } from 'vitest';
import { isBadCursor } from './errors.js';
import { MAX_TEXT } from './shared.js';
const DEFAULTS = [
    { id: '00000000-0000-4000-8000-000000000001', email: 'admin@example.com', name: 'Admin' },
    { id: '00000000-0000-4000-8000-000000000002', email: 'king@example.com', name: 'King' }
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MISSING = '00000000-0000-4000-8000-00000000dead';
const bytes = () => new Uint8Array([1, 2, 3, 250]);
export function runStoreContract(makeStore, authors = DEFAULTS) {
    const [admin, king] = authors;
    const make = async (store, over = {}) => (await store.createRequest({ title: over.title ?? 't', body: 'b', where: null, ui: false, brand: over.brand ?? null }, { body: 'b', author: admin, files: over.files ?? [] })).id;
    const put = (store) => store.putFile({ name: 'a.png', type: 'image/png', bytes: bytes() });
    const read = async (store, id) => (await store.getRequest(id));
    describe('RequestStore contract', () => {
        it('creates a request as new, waiting on the king, with its filed event', async () => {
            const s = await makeStore();
            const { request, events } = await read(s, await make(s));
            expect(request).toMatchObject({ status: 'new', waiting_on: 'king', pr_number: null, preview_url: null, brand: null, ui: false });
            expect(request.author.id).toBe(admin.id);
            expect(events.map((e) => [e.kind, e.body, e.author.id])).toEqual([['filed', 'b', admin.id]]);
            expect(events[0].id).toMatch(UUID);
            expect(Number.isNaN(Date.parse(events[0].date_created))).toBe(false);
        });
        it('writes neither the request nor the event when a file is bad', async () => {
            const s = await makeStore();
            await expect(make(s, { files: [MISSING] })).rejects.toThrow();
            expect(await s.listRequests({})).toEqual([]);
        });
        it('answers null for unknown and malformed ids', async () => {
            const s = await makeStore();
            for (const id of [MISSING, 'nope', "' or 1=1 --", '']) {
                expect(await s.getRequest(id)).toBeNull();
                expect(await s.getFile(id)).toBeNull();
            }
        });
        it('moves a status only from the expected one, exactly once under contention', async () => {
            const s = await makeStore();
            const id = await make(s);
            expect(await s.casStatus(id, 'preview', { status: 'shipping', waiting_on: 'king' })).toBe(false);
            expect((await read(s, id)).request.status).toBe('new');
            const results = await Promise.all(Array.from({ length: 8 }, () => s.casStatus(id, 'new', { status: 'working', waiting_on: 'king' })));
            expect(results.filter(Boolean)).toHaveLength(1);
            expect((await read(s, id)).request.date_updated).not.toBeNull();
            expect(await s.casStatus(MISSING, 'new', { status: 'working', waiting_on: 'king' })).toBe(false);
        });
        it('keeps every event, in the order written', async () => {
            const s = await makeStore();
            const id = await make(s);
            const written = [];
            for (let i = 0; i < 5; i++)
                written.push((await s.appendEvent(id, { kind: 'comment', body: `${i}`, author: king, files: [] })).id);
            const { events } = await read(s, id);
            expect(events.slice(1).map((e) => e.id)).toEqual(written);
            expect(events[1].author.id).toBe(king.id);
        });
        it('keeps a long body whole: an approve is its preview line plus MAX_TEXT of note', async () => {
            const s = await makeStore();
            const id = await make(s);
            const body = `Preview ${MISSING}\n${'é'.repeat(MAX_TEXT)}`;
            await s.appendEvent(id, { kind: 'approve', body, author: admin, files: [] });
            expect((await read(s, id)).events.at(-1).body).toBe(body);
        });
        /** Pages until an empty page. */
        const drain = async (s, limit, after) => {
            const events = [];
            for (let i = 0; i < 100; i++) {
                const page = await s.listEvents({ after, limit });
                expect(page.events.length).toBeLessThanOrEqual(limit);
                after = page.cursor;
                if (!page.events.length)
                    return { events, cursor: page.cursor };
                events.push(...page.events);
            }
            throw new Error('the feed never ran out');
        };
        it('feeds every request\'s events once, in write order, at any page size', async () => {
            const s = await makeStore();
            const a = await make(s);
            const b = await make(s);
            for (const [id, body] of [[a, '1'], [b, '2'], [a, '3'], [b, '4']])
                await s.appendEvent(id, { kind: 'comment', body, author: king, files: [] });
            for (const limit of [1, 2, 100]) {
                const { events } = await drain(s, limit);
                expect(events.map((e) => [e.requestId, e.kind, e.body])).toEqual([
                    [a, 'filed', 'b'],
                    [b, 'filed', 'b'],
                    [a, 'comment', '1'],
                    [b, 'comment', '2'],
                    [a, 'comment', '3'],
                    [b, 'comment', '4']
                ]);
            }
            const [first] = (await s.listEvents({ limit: 1 })).events;
            expect(first).toEqual({ ...(await read(s, a)).events[0], requestId: a });
        });
        it('returns from a cursor only what was written after it', async () => {
            const s = await makeStore();
            const empty = await s.listEvents({ limit: 10 });
            expect(empty.events).toEqual([]);
            const id = await make(s);
            const head = await drain(s, 10, empty.cursor);
            expect(head.events.map((e) => e.requestId)).toEqual([id]);
            const again = await s.listEvents({ after: head.cursor, limit: 10 });
            expect(again.events).toEqual([]);
            const added = await s.appendEvent(id, { kind: 'comment', body: 'x', author: admin, files: [] });
            const next = await drain(s, 10, again.cursor);
            expect(next.events.map((e) => e.id)).toEqual([added.id]);
            expect((await s.listEvents({ after: next.cursor, limit: 10 })).events).toEqual([]);
        });
        it('misses no event written while the feed is being read', async () => {
            const s = await makeStore();
            const id = await make(s);
            let cursor = (await drain(s, 10)).cursor;
            const seen = [];
            const writes = Array.from({ length: 8 }, (_, i) => s.appendEvent(id, { kind: 'comment', body: `${i}`, author: admin, files: [] }));
            const poll = async () => {
                const page = await s.listEvents({ after: cursor, limit: 3 });
                cursor = page.cursor;
                seen.push(...page.events.map((e) => e.id));
            };
            await Promise.all([poll(), poll().then(poll)]);
            const written = (await Promise.all(writes)).map((e) => e.id);
            seen.push(...(await drain(s, 3, cursor)).events.map((e) => e.id));
            expect([...new Set(seen)].sort()).toEqual(written.sort());
        });
        it('keeps a refused write out of the feed', async () => {
            const s = await makeStore();
            await expect(make(s, { files: [MISSING] })).rejects.toThrow();
            expect((await s.listEvents({ limit: 10 })).events).toEqual([]);
        });
        it('refuses a cursor it did not make with BadCursorError, and only that', async () => {
            const s = await makeStore();
            await make(s);
            for (const after of ['nope', "' or 1=1 --", '', '-1']) {
                const e = await s.listEvents({ after, limit: 10 }).then(() => null, (e) => e);
                expect(isBadCursor(e), `after ${JSON.stringify(after)}`).toBe(true);
            }
            const e = await s.listEvents({ limit: 0 }).then(() => null, (e) => e);
            expect(e).toBeTruthy();
            expect(isBadCursor(e)).toBe(false);
        });
        it('refuses a limit that would look like the end', async () => {
            const s = await makeStore();
            await make(s);
            for (const limit of [0, -1, 1.5, Number.NaN])
                await expect(s.listEvents({ limit })).rejects.toThrow();
        });
        it('hands out copies: changing what was read changes nothing', async () => {
            const s = await makeStore();
            const id = await make(s);
            const got = await read(s, id);
            got.events[0].body = 'changed';
            got.events.pop();
            got.request.status = 'live';
            (await s.listEvents({ limit: 1 })).events[0].body = 'changed';
            expect((await s.listEvents({ limit: 1 })).events[0].body).toBe('b');
            const again = await read(s, id);
            expect(again.events.map((e) => e.body)).toEqual(['b']);
            expect(again.request.status).toBe('new');
        });
        it('serves a file only once it is on an event, and names that request', async () => {
            const s = await makeStore();
            const file = await put(s);
            expect(await s.getFile(file)).toBeNull();
            const id = await make(s, { files: [file] });
            const got = (await s.getFile(file));
            expect(got).toMatchObject({ name: 'a.png', type: 'image/png', requestId: id });
            expect(new Uint8Array(await new Response(got.bytes).arrayBuffer())).toEqual(bytes());
            expect((await read(s, id)).events[0].files).toEqual([{ id: file, name: 'a.png', type: 'image/png' }]);
        });
        it('never moves a file to a second event, and writes nothing when asked to', async () => {
            const s = await makeStore();
            const file = await put(s);
            const first = await make(s, { files: [file] });
            const second = await make(s);
            const fresh = await put(s);
            for (const files of [[file], [fresh, file], [fresh, fresh], [MISSING]])
                await expect(s.appendEvent(second, { kind: 'comment', body: null, author: admin, files })).rejects.toThrow();
            expect((await read(s, second)).events).toHaveLength(1);
            expect((await s.getFile(file)).requestId).toBe(first);
            expect(await s.getFile(fresh)).toBeNull();
        });
        it('refuses an event on an unknown request', async () => {
            const s = await makeStore();
            await expect(s.appendEvent(MISSING, { kind: 'comment', body: 'x', author: admin, files: [] })).rejects.toThrow();
        });
        it('deletes unused uploads and never a file on an event', async () => {
            const s = await makeStore();
            const used = await put(s);
            const unused = await put(s);
            const id = await make(s, { files: [used] });
            await s.deleteFiles([used, unused, MISSING]);
            expect(await s.getFile(used)).not.toBeNull();
            await expect(s.appendEvent(id, { kind: 'comment', body: null, author: admin, files: [unused] })).rejects.toThrow();
        });
        it('filters the list by open, PR, waiting side and brand', async () => {
            const s = await makeStore();
            const a = await make(s, { title: 'a' });
            const b = await make(s, { title: 'b', brand: 'tww' });
            const c = await make(s, { title: 'c' });
            await s.setPreview(a, { pr_number: 57, preview_url: 'https://pr-57.preview.example.com' });
            await s.casStatus(b, 'new', { status: 'question', waiting_on: 'admin' });
            await s.casStatus(c, 'new', { status: 'dropped', waiting_on: 'none' });
            const ids = async (q) => (await s.listRequests(q)).map((r) => r.id).sort();
            expect(await ids({})).toEqual([a, b, c].sort());
            expect(await ids({ open: true })).toEqual([a, b].sort());
            expect(await ids({ pr: 57 })).toEqual([a]);
            expect(await ids({ pr: 58 })).toEqual([]);
            expect(await ids({ waitingOn: 'admin' })).toEqual([b]);
            expect(await ids({ brand: 'tww' })).toEqual([b]);
            expect(await ids({ brand: null })).toEqual([a, c].sort());
            expect(await ids({ pr: 57, brand: 'tww' })).toEqual([]);
            // A storefront preview asks for its brand and its PR together (previewBrands).
            await s.setPreview(b, { pr_number: 57, preview_url: 'https://pr-57-tww.preview.example.com' });
            expect(await ids({ pr: 57, brand: 'tww' })).toEqual([b]);
            expect(await ids({ pr: 57, brand: null })).toEqual([a]);
            expect(await ids({ pr: 58, brand: 'tww' })).toEqual([]);
            expect(await ids({ limit: 2 })).toHaveLength(2);
            expect((await s.listRequests({ limit: 1 }))[0].id).toBe((await s.listRequests({}))[0].id);
            expect(await s.waitingCount()).toBe(1);
            expect((await read(s, a)).request).toMatchObject({ pr_number: 57, preview_url: 'https://pr-57.preview.example.com' });
        });
    });
}
