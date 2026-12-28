/**
 * The king's side, on the server: what the project's agent may read and post, by its
 * token. A site mounts these at KING_ROUTES (paths.ts); the king's CLI calls them
 * through createKingClient (./king-client).
 *
 * The king token is accepted here only, and these handlers accept nothing else: no
 * session, no Origin scope. The king posts only its own kinds (KING_KINDS); the server
 * decides every status move (afterKing). The approver lists never leave the server:
 * ship-check runs here and claims the request (shipping -> merging) before the merge.
 */
import { approvedPreviewOf, previewBody, SHA, shipCheck } from './agent.js';
import { isBadCursor, RequestError } from './errors.js';
import { fileHeaders } from './files.js';
import { safePreviewUrl } from './flows.js';
import { checkOrigins, previewOf, previewPattern } from './scope.js';
import { afterKing, KING_KINDS, MAX_TEXT, STATUSES } from './shared.js';
/** The longest a feed call waits for something new. Under nginx's default 60 s proxy timeout. */
export const MAX_WAIT_S = 50;
/** Ship-check refuses past this many events: check by hand. */
export const SHIP_EVENTS_LIMIT = 500;
const MAX_KING_BODY = 64 * 1024;
const FEED_PAGE = 100;
const MAX_PREVIEW_URL = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** At least this long, or the token is refused whatever is sent. */
export const MIN_KING_TOKEN = 32;
/**
 * Whether `request` carries `Authorization: Bearer <token>`. Both sides are hashed
 * (SHA-256) and the digests compared in constant time. An unset or short token refuses everything.
 */
export async function kingTokenOk(request, token) {
    if (typeof token !== 'string' || token.length < MIN_KING_TOKEN)
        return false;
    const m = /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') ?? '');
    if (!m)
        return false;
    const enc = new TextEncoder();
    const [a, b] = await Promise.all([
        crypto.subtle.digest('SHA-256', enc.encode(m[1])),
        crypto.subtle.digest('SHA-256', enc.encode(token))
    ]);
    const x = new Uint8Array(a);
    const y = new Uint8Array(b);
    let diff = 0;
    for (let i = 0; i < x.length; i++)
        diff |= x[i] ^ y[i];
    return diff === 0;
}
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
/** A bad repository name fails at start-up. */
export function checkRepos(repos) {
    for (const r of [repos.site, ...Object.values(repos.brands ?? {})])
        if (typeof r !== 'string' || !REPO.test(r))
            throw new Error(`repos: "${r}" is not owner/name`);
}
export const repoOf = (repos, brand) => brand === null ? repos.site : Object.hasOwn(repos.brands ?? {}, brand) ? repos.brands[brand] : null;
/** The PR number a preview URL is for, when it is on one of the preview hosts; null when it is not. */
function previewUrlPr(url, config, brand) {
    const origin = /^(https:\/\/[^/?#@]+)/.exec(url)?.[1] ?? '';
    const p = previewOf(origin, config);
    if (p && p.brand === brand)
        return p.pr;
    const host = brand !== null && Object.hasOwn(config.storefrontPreviewHosts ?? {}, brand) ? config.storefrontPreviewHosts[brand] : null;
    const m = host ? previewPattern(host).exec(origin) : null;
    return m ? Number(m[1]) : null;
}
const authorOf = (a) => a.email || a.name || null;
export function kingFlows({ store, auth, config, repos, pollMs = 2000 }) {
    const summary = (r) => ({
        id: r.id,
        title: r.title,
        status: r.status,
        waiting_on: r.waiting_on,
        date_created: r.date_created,
        date_updated: r.date_updated,
        author: authorOf(r.author),
        brand: r.brand,
        repo: repoOf(repos, r.brand),
        pr_number: r.pr_number,
        preview_url: safePreviewUrl(r.preview_url, config, r.brand),
        ui: r.ui
    });
    const event = (e, kingId) => ({
        id: e.id,
        kind: e.kind,
        body: e.body,
        date_created: e.date_created,
        author: e.author.id === kingId ? 'king' : authorOf(e.author),
        king: e.author.id === kingId,
        files: e.files
    });
    async function load(id) {
        const found = UUID.test(id) ? await store.getRequest(id) : null;
        if (!found)
            throw new RequestError(404, 'No such request.');
        return found;
    }
    async function king() {
        const id = await auth.kingId();
        if (!id)
            throw new Error('kingId() gave no id');
        return { id, email: null, name: 'king' };
    }
    /** Moves the status back after a failed write; logged when even that fails. */
    async function undo(id, from, to, what) {
        const lost = `[site-requests] ${id}: status moved to ${from} but ${what}, and it could not be moved back to ${to.status}`;
        try {
            if (!(await store.casStatus(id, from, to)))
                console.error(lost);
        }
        catch (e) {
            console.error(lost, e);
        }
    }
    async function verdict(id) {
        const { request, events } = await load(id);
        const kingId = await auth.kingId();
        const repo = repoOf(repos, request.brand);
        if (events.length >= SHIP_EVENTS_LIMIT)
            return { v: { ok: false, reason: `${SHIP_EVENTS_LIMIT} or more events; check by hand` }, request, repo };
        const ship = events.map((e) => ({
            id: e.id,
            kind: e.kind,
            body: e.body,
            date_created: e.date_created,
            user: e.author.id || null,
            email: e.author.email
        }));
        // A claimed request is checked as it was when claimed, so the refusal can name what was claimed.
        const v = shipCheck({ ...request, status: request.status === 'merging' ? 'shipping' : request.status }, ship, kingId, await auth.approvers());
        return { v, request, repo };
    }
    return {
        async list(all) {
            return (await store.listRequests({ open: !all, limit: 200 })).map(summary);
        },
        async show(id) {
            const { request, events } = await load(id);
            const kingId = await auth.kingId();
            return {
                request: { ...summary(request), body: request.body, where: request.where },
                events: events.map((e) => event(e, kingId))
            };
        },
        async file(id) {
            const f = UUID.test(id) ? await store.getFile(id) : null;
            return f ? new Response(f.bytes, { headers: fileHeaders(f.name, f.type) }) : null;
        },
        /**
         * A king event. In order: check everything, move the status by compare-and-set (409 if it moved),
         * then for a preview link the PR and URL, then write the event. A failure after the move undoes it.
         */
        async post(id, input) {
            const kind = input.kind;
            if (!KING_KINDS.includes(kind))
                throw new RequestError(400, `kind: one of ${KING_KINDS.join(', ')}`);
            if (input.status !== undefined && !STATUSES.includes(input.status))
                throw new RequestError(400, `status: one of ${STATUSES.join(', ')}`);
            const text = (typeof input.body === 'string' ? input.body : '').trim();
            if (text.length > MAX_TEXT)
                throw new RequestError(400, `Up to ${MAX_TEXT} characters (${text.length} now).`);
            if ((kind === 'question' || kind === 'reply') && !text)
                throw new RequestError(400, `A ${kind} needs a body.`);
            const linked = input.sha !== undefined || input.pr !== undefined || input.preview !== undefined;
            if (kind !== 'preview' && linked)
                throw new RequestError(400, '--sha, --pr and --preview go with a preview only.');
            const { request } = await load(id);
            let sha = '';
            if (kind === 'preview') {
                sha = typeof input.sha === 'string' ? input.sha.toLowerCase() : '';
                if (!SHA.test(sha))
                    throw new RequestError(400, 'A preview needs --sha, the full 40-character head commit it shows.');
                const pr = input.pr;
                if (!Number.isInteger(pr) || pr < 1 || pr > 999999)
                    throw new RequestError(400, 'A preview needs --pr, the pull request number.');
                const url = typeof input.preview === 'string' ? input.preview : '';
                if (url.length > MAX_PREVIEW_URL || /[\p{Cc}\p{Cf}]/u.test(url))
                    throw new RequestError(400, `A preview URL is at most ${MAX_PREVIEW_URL} characters, with no control or format characters.`);
                // On the request's own preview host (its brand's, or the site's for brand null) and for this very PR:
                // not the site itself, not a link origin, not another brand's preview.
                const at = safePreviewUrl(url, config, request.brand) ? previewUrlPr(url, config, request.brand) : null;
                if (at === null)
                    throw new RequestError(400, `A preview needs --preview, a URL on this request's own preview host (brand ${request.brand ?? 'none: the site'}).`);
                if (at !== pr)
                    throw new RequestError(400, `The preview URL is for PR ${at}, not PR ${pr}.`);
            }
            const next = afterKing(kind, request.status, input.status);
            if (!next)
                throw new RequestError(409, `A ${kind}${input.status ? ` to ${input.status}` : ''} isn't possible while the request is ${request.status}.`);
            // Everything that can fail without writing runs before the move: a status never moves without its event.
            const me = await king();
            const was = { status: request.status, waiting_on: request.waiting_on };
            if (!(await store.casStatus(id, was.status, next)))
                throw new RequestError(409, 'The request changed just now. Show it again and retry.');
            let linkedNow = false;
            let written = null;
            try {
                if (kind === 'preview') {
                    await store.setPreview(id, { pr_number: input.pr, preview_url: input.preview });
                    linkedNow = true;
                }
                written = await store.appendEvent(id, {
                    kind,
                    body: (kind === 'preview' ? previewBody(sha, text) : text) || null,
                    author: me,
                    files: []
                });
            }
            catch (e) {
                if (linkedNow && request.pr_number !== null && request.preview_url !== null) {
                    try {
                        await store.setPreview(id, { pr_number: request.pr_number, preview_url: request.preview_url });
                    }
                    catch (back) {
                        console.error(`[site-requests] ${id}: could not restore the PR link`, back);
                    }
                }
                await undo(id, next.status, was, `the ${kind} event was not written`);
                throw e;
            }
            if (kind === 'preview') {
                // An approve of the older preview may have landed between the move and the write: the request is then
                // shipping on a preview nobody approved. Hand it back to the admin; an approve of this one stands.
                const now = await load(id);
                if (now.request.status === 'shipping') {
                    const approve = [...now.events].reverse().find((e) => e.kind === 'approve');
                    if (approvedPreviewOf(approve?.body) !== written.id)
                        await store.casStatus(id, 'shipping', { status: 'preview', waiting_on: 'admin' });
                }
                return { status: (await load(id)).request.status };
            }
            return { status: next.status };
        },
        /** The dry run: whether the request may ship, and what. Claims nothing. */
        async shipCheck(id) {
            const { v, request, repo } = await verdict(id);
            if (!v.ok)
                return v;
            if (!repo)
                return { ok: false, reason: `no repository is configured for brand ${request.brand}` };
            if (request.status === 'merging')
                return { ok: false, reason: `already claimed: merging ${repo} PR #${v.pr} at ${v.sha}` };
            return { ok: true, repo, pr: v.pr, sha: v.sha };
        },
        /**
         * Ship-check that claims (S4): only when the check passes, `head` is the approved preview's commit (the
         * PR head the king just read), and the status is still shipping does it move to merging. Then it checks
         * again on what the store now holds, and gives the request back unless the answer is the same.
         */
        async ship(id, head) {
            const { v, request, repo } = await verdict(id);
            if (request.status === 'merging')
                throw new RequestError(409, v.ok
                    ? `Already claimed: merging ${repo} PR #${v.pr} at ${v.sha}. Merge it, then post live; or release it (release <id> --reason).`
                    : 'Already claimed (merging). Post live after the merge, or release it (release <id> --reason).');
            if (!v.ok)
                throw new RequestError(409, `Not ready: ${v.reason}.`);
            if (!repo)
                throw new RequestError(409, `No repository is configured for brand ${request.brand}.`);
            const sha = (head ?? '').toLowerCase();
            if (!SHA.test(sha))
                throw new RequestError(400, 'Send the PR head commit (40 hex characters).');
            if (sha !== v.sha)
                throw new RequestError(409, `The PR head is ${sha}, but the approved preview is ${v.sha}.`);
            const claimed = { status: 'merging', waiting_on: 'king' };
            const back = { status: 'shipping', waiting_on: 'king' };
            if (!(await store.casStatus(id, 'shipping', claimed)))
                throw new RequestError(409, 'The request changed just now. Run ship-check again.');
            // From here every way out but success gives the request back: a claim stands only re-checked and on the timeline.
            try {
                const again = await verdict(id);
                if (!again.v.ok || again.v.sha !== v.sha || again.v.pr !== v.pr) {
                    await undo(id, 'merging', back, 'it changed during the claim');
                    throw new RequestError(409, 'The request changed during the claim. Run ship-check again.');
                }
            }
            catch (e) {
                if (!(e instanceof RequestError))
                    await undo(id, 'merging', back, 'the re-check after the claim failed');
                throw e;
            }
            try {
                await store.appendEvent(id, { kind: 'status', body: `Merging ${repo} PR #${v.pr} at ${v.sha}`, author: await king(), files: [] });
            }
            catch (e) {
                await undo(id, 'merging', back, 'the status event was not written');
                throw e;
            }
            return { ok: true, repo, pr: v.pr, sha: v.sha };
        },
        /** The way out of merging when the merge did not happen: back to shipping, with the reason on the timeline. */
        async release(id, reason) {
            const text = (reason ?? '').trim();
            if (!text)
                throw new RequestError(400, 'Say why (--reason).');
            if (text.length > MAX_TEXT)
                throw new RequestError(400, `Up to ${MAX_TEXT} characters.`);
            const { request } = await load(id);
            if (request.status !== 'merging')
                throw new RequestError(409, `The request is ${request.status}, not merging.`);
            const back = { status: 'shipping', waiting_on: 'king' };
            if (!(await store.casStatus(id, 'merging', back)))
                throw new RequestError(409, 'The request changed just now.');
            try {
                await store.appendEvent(id, { kind: 'status', body: `Not merged: ${text}`, author: await king(), files: [] });
            }
            catch (e) {
                await undo(id, 'shipping', { status: 'merging', waiting_on: 'king' }, 'the status event was not written');
                throw e;
            }
            return { status: 'shipping' };
        },
        /** The cursor at the end of the feed: where a new watcher starts. */
        async head() {
            let cursor;
            for (;;) {
                const page = await store.listEvents({ after: cursor, limit: FEED_PAGE });
                cursor = page.cursor;
                if (!page.events.length)
                    return cursor;
            }
        },
        /**
         * Everything not by the king after `after`, waiting up to `waitMs` for something to come. The king's own
         * events are skipped, but the cursor still moves past them. An empty answer still gives a cursor.
         */
        async feed(after, waitMs, signal) {
            const kingId = await auth.kingId();
            const until = Date.now() + waitMs;
            let cursor = after;
            for (;;) {
                for (;;) {
                    let page;
                    try {
                        page = await store.listEvents({ after: cursor, limit: FEED_PAGE });
                    }
                    catch (e) {
                        // Only the store can tell a cursor it did not make from its own failure (a 500 keeps the watcher's cursor).
                        if (isBadCursor(e))
                            throw new RequestError(400, 'bad_cursor');
                        throw e;
                    }
                    cursor = page.cursor;
                    const theirs = page.events.filter((e) => e.author.id !== kingId);
                    if (theirs.length) {
                        const titles = new Map();
                        for (const r of new Set(theirs.map((e) => e.requestId)))
                            titles.set(r, (await store.getRequest(r))?.request.title ?? '');
                        return {
                            cursor,
                            events: theirs.map((e) => ({
                                id: e.id,
                                kind: e.kind,
                                date_created: e.date_created,
                                author: authorOf(e.author),
                                king: false,
                                request: e.requestId,
                                title: titles.get(e.requestId) ?? ''
                            }))
                        };
                    }
                    if (!page.events.length)
                        break;
                }
                const left = until - Date.now();
                if (left <= 0 || signal?.aborted)
                    return { events: [], cursor: cursor };
                await new Promise((r) => setTimeout(r, Math.min(pollMs, left)));
            }
        }
    };
}
const PRIVATE = { 'cache-control': 'private, no-store' };
const fail = (status, error) => Response.json({ ok: false, error }, { status, headers: PRIVATE });
const ok = (body) => Response.json(body, { headers: PRIVATE });
/** A JSON body of at most MAX_KING_BODY bytes, as an object. */
async function jsonOf(request) {
    const ct = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (ct !== 'application/json')
        throw new RequestError(415, 'Send JSON.');
    const len = Number(request.headers.get('content-length') ?? NaN);
    if (Number.isFinite(len) && len > MAX_KING_BODY)
        throw new RequestError(413, 'That is too large.');
    const chunks = [];
    let size = 0;
    for await (const c of request.body ?? []) {
        if ((size += c.byteLength) > MAX_KING_BODY)
            throw new RequestError(413, 'That is too large.');
        chunks.push(c);
    }
    let j;
    try {
        j = JSON.parse(new TextDecoder().decode(concat(chunks, size)));
    }
    catch {
        throw new RequestError(400, 'The request is not valid JSON.');
    }
    if (typeof j !== 'object' || j === null || Array.isArray(j))
        throw new RequestError(400, 'The request is not valid JSON.');
    return j;
}
function concat(chunks, size) {
    const out = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
        out.set(c, at);
        at += c.byteLength;
    }
    return out;
}
const str = (v) => (typeof v === 'string' ? v : undefined);
/** A string, or absent; anything else is refused rather than dropped. */
function strOpt(j, key) {
    const v = j[key];
    if (v === undefined || v === null)
        return undefined;
    if (typeof v !== 'string')
        throw new RequestError(400, `${key} must be a string.`);
    return v;
}
/**
 * The king's route handlers. A site mounts them at (KING_BASE = /api/site-requests/king):
 *   GET  {base}/requests[?all=1]           list
 *   GET  {base}/requests/[id]              show
 *   POST {base}/requests/[id]/events       post        {kind, body, status?, sha?, pr?, preview?}
 *   GET  {base}/requests/[id]/ship         shipCheck   (dry run)
 *   POST {base}/requests/[id]/ship         ship        {sha}: claims shipping -> merging
 *   POST {base}/requests/[id]/release      release     {reason}: merging -> shipping
 *   GET  {base}/files/[id]                 file
 *   GET  {base}/events[?after=&wait=&head=1] events
 *   GET  {base}/repos                      repos
 */
export function createKingApi(api) {
    const { isKing, isPreview, repos, config } = api;
    checkOrigins(config);
    checkRepos(repos);
    const flows = kingFlows(api);
    const handler = (fn) => async (event) => {
        try {
            if (isPreview)
                return fail(404, 'Not found');
            if (!(await isKing(event)))
                return fail(401, 'King token refused.');
            return await fn(event);
        }
        catch (e) {
            if (e instanceof RequestError)
                return fail(e.status, e.message);
            console.error('[site-requests] king', e);
            return fail(500, 'Something went wrong.');
        }
    };
    return {
        list: handler(async ({ request }) => ok({ requests: await flows.list(new URL(request.url).searchParams.get('all') === '1') })),
        show: handler(async ({ params }) => ok(await flows.show(params.id ?? ''))),
        post: handler(async ({ request, params }) => {
            const j = await jsonOf(request);
            const r = await flows.post(params.id ?? '', {
                kind: str(j.kind),
                body: strOpt(j, 'body'),
                status: strOpt(j, 'status'),
                sha: strOpt(j, 'sha'),
                pr: typeof j.pr === 'number' ? j.pr : j.pr === undefined ? undefined : NaN,
                preview: strOpt(j, 'preview')
            });
            return ok({ ok: true, ...r });
        }),
        shipCheck: handler(async ({ params }) => ok(await flows.shipCheck(params.id ?? ''))),
        ship: handler(async ({ request, params }) => ok(await flows.ship(params.id ?? '', str((await jsonOf(request)).sha) ?? ''))),
        release: handler(async ({ request, params }) => ok({ ok: true, ...(await flows.release(params.id ?? '', str((await jsonOf(request)).reason) ?? '')) })),
        file: handler(async ({ params }) => (await flows.file(params.id ?? '')) ?? fail(404, 'No such file.')),
        events: handler(async ({ request }) => {
            const q = new URL(request.url).searchParams;
            if (q.get('head') === '1')
                return ok({ events: [], cursor: await flows.head() });
            const wait = Math.min(Math.max(Number(q.get('wait') ?? 0) || 0, 0), MAX_WAIT_S);
            return ok(await flows.feed(q.get('after') ?? undefined, wait * 1000, request.signal));
        }),
        repos: handler(async () => ok({ site: repos.site, brands: { ...(repos.brands ?? {}) } }))
    };
}
