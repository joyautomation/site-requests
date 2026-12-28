/**
 * What an admin can do, over the store and auth adapters. Every flow takes the
 * call's Scope (scope.ts) and there is no default. The author of anything is the
 * signed-in user, never a form field.
 */
import { commitOf, mayApprove } from './agent.js';
import { RequestError } from './errors.js';
import { checkFiles, fileHeaders, type CheckedFile } from './files.js';
import { canApprove, canFile, canSee, checkOrigins, previewOf, previewPattern, type OriginConfig, type Scope } from './scope.js';
import {
	ADMIN_KINDS,
	PREVIEW_KINDS,
	afterAdmin,
	cleanWhere,
	deriveTitle,
	latestKingPreview,
	MAX_TEXT,
	MAX_TITLE,
	oneLine,
	type AdminKind,
	type RequestDetail,
	type RequestSummary,
	type Status,
	type TimelineEvent
} from './shared.js';
import type { AuthedUser, AuthorRef, RequestAuth, RequestStore, StoredEvent, StoredRequest } from './store.js';

export type FlowConfig = OriginConfig & {
	/** What admins call the site, e.g. `example.com`. Used in messages. */
	siteName: string;
	/** Other origins a request's preview link may point at, such as staging. */
	linkOrigins?: string[];
	/** Each storefront's preview host, e.g. `{ tww: 'preview.thingswithwords.shop' }`: a request of
	 *  that brand may link to `https://pr-N.<host>`. The site's own `previewHost` is for its own requests. */
	storefrontPreviewHosts?: Record<string, string>;
};

/** A bad host fails at start-up. */
export function checkFlowConfig(config: FlowConfig): void {
	checkOrigins(config);
	for (const host of Object.values(config.storefrontPreviewHosts ?? {})) {
		previewPattern(host);
		// A storefront's previews under the site's host are previewBrands; this would let its links point at the site's.
		if (host === config.previewHost)
			throw new Error(`storefrontPreviewHosts must not be the site's previewHost ("${host}"); list the brand in previewBrands`);
	}
}

export type Deps = { store: RequestStore; auth: Pick<RequestAuth, 'reject' | 'kingId' | 'approvers'>; config: FlowConfig };

const LIST_LIMIT = 200;

function open(scope: Scope): asserts scope is Exclude<Scope, { kind: 'other' }> {
	if (scope.kind === 'other') throw new RequestError(403, 'Requests from this origin are not allowed.');
}

/** Every read: a signed-in admin, never the king. */
async function mayRead({ auth }: Deps, user: AuthedUser): Promise<void> {
	if (user.role !== 'admin' || user.id === (await auth.kingId()))
		throw new RequestError(403, 'Only an admin can do that.');
}

/** Before every write: an admin (never the king), re-checked against the source of truth. */
async function mayWrite(deps: Deps, scope: Scope, user: AuthedUser): Promise<void> {
	await mayRead(deps, user);
	const why = await deps.auth.reject(user);
	// The site's own words may name the admin, so a preview gets ours.
	if (why !== null) throw new RequestError(403, scope.kind === 'main' ? why : 'You are not allowed to do that.');
}

const authorRef = (u: AuthedUser): AuthorRef => ({ id: u.id, email: u.email, name: u.name });
/** A preview runs the PR's own code, so it gets no email: not as a fallback, not even one typed as a name. */
function who(a: AuthorRef, scope: Scope, fallback = 'Admin'): string | null {
	if (scope.kind === 'main') return a.name || a.email || null;
	const name = (a.name ?? '').trim();
	// The first word only, as #57 shows the first name.
	return name && !name.includes('@') ? name.split(/\s+/)[0] : fallback;
}

/** Only a link to the site, a listed origin or the request's own preview host reaches the page:
 *  the site's for its own requests (brand null); for a storefront's, `pr-N-<brand>.<previewHost>`
 *  when the brand is in `previewBrands`, or its own `storefrontPreviewHosts` host. */
export function safePreviewUrl(url: string | null | undefined, config: FlowConfig, brand: string | null = null): string | null {
	if (!url || /[\s\\]/.test(url)) return null;
	const m = /^(https:\/\/[^/?#@]+)([/?#]|$)/.exec(url);
	if (!m) return null;
	const origin = m[1];
	if (origin === config.mainOrigin || config.linkOrigins?.includes(origin)) return url;
	if (brand !== null && config.previewBrands?.includes(brand) && previewOf(origin, config)?.brand === brand) return url;
	const host =
		brand === null
			? config.previewHost
			: Object.hasOwn(config.storefrontPreviewHosts ?? {}, brand)
				? config.storefrontPreviewHosts![brand]
				: undefined;
	return host && previewPattern(host).test(origin) ? url : null;
}

const summary = (r: StoredRequest, config: FlowConfig, scope: Scope): RequestSummary => ({
	id: r.id,
	title: r.title,
	status: r.status,
	waiting_on: r.waiting_on,
	date_created: r.date_created,
	date_updated: r.date_updated,
	author: who(r.author, scope),
	pr_number: r.pr_number,
	preview_url: safePreviewUrl(r.preview_url, config, r.brand),
	brand: r.brand
});

const timeline = (e: StoredEvent, kingId: string, scope: Scope): TimelineEvent => ({
	id: e.id,
	kind: e.kind,
	body: e.body,
	author: who(e.author, scope, e.author.id === kingId ? 'Agent' : 'Admin'),
	king: e.author.id === kingId,
	date_created: e.date_created,
	files: e.files
});

/** What the store is asked for: a preview always gets its own PR's requests of its own brand
 *  (null: the site itself), whatever `pr` asks; a storefront always gets its own brand's. */
function scoped(scope: Scope, pr: number | undefined): { pr?: number; brand?: string | null } {
	if (scope.kind === 'preview') return { pr: scope.pr, brand: scope.brand };
	if (scope.kind === 'storefront') return { pr, brand: scope.brand };
	return { pr };
}

export async function listRequests(
	deps: Deps,
	scope: Scope,
	user: AuthedUser,
	query: { open?: boolean; pr?: number } = {}
): Promise<RequestSummary[]> {
	open(scope);
	await mayRead(deps, user);
	const { store, config } = deps;
	const rows = await store.listRequests({ open: query.open, ...scoped(scope, query.pr), limit: LIST_LIMIT });
	// The store filtered; this is the second lock.
	return rows.filter((r) => canSee(scope, r)).map((r) => summary(r, config, scope));
}

/** For the Request button's badge; on a preview it counts that PR's only, on a storefront its brand's. */
export async function waitingCount(deps: Deps, scope: Scope, user: AuthedUser): Promise<number> {
	open(scope);
	await mayWrite(deps, scope, user);
	if (scope.kind === 'main') return deps.store.waitingCount();
	const rows = await deps.store.listRequests({ ...scoped(scope, undefined), waitingOn: 'admin' });
	return rows.filter((r) => canSee(scope, r)).length;
}

export async function getRequest(
	deps: Deps,
	scope: Scope,
	user: AuthedUser,
	id: string
): Promise<{ request: RequestDetail; events: TimelineEvent[] }> {
	open(scope);
	await mayRead(deps, user);
	const { store, auth, config } = deps;
	const found = await store.getRequest(id);
	if (!found) throw new RequestError(404, 'No such request.');
	// 404 for both, so a preview or a storefront can't tell another's request from a missing one.
	if (!canSee(scope, found.request)) throw new RequestError(404, 'No such request.');
	const kingId = await auth.kingId();
	const r = found.request;
	return {
		request: { ...summary(r, config, scope), body: r.body, where: r.where, ui: r.ui },
		events: found.events.map((e) => timeline(e, kingId, scope))
	};
}

/** Stores the uploads; if one fails, the earlier ones are deleted. */
async function upload(store: RequestStore, files: CheckedFile[]): Promise<string[]> {
	const ids: string[] = [];
	try {
		for (const f of files) ids.push(await store.putFile(f));
	} catch (e) {
		await discard(store, ids);
		throw e;
	}
	return ids;
}

/** Best effort: an orphaned upload is logged, and the first error still goes up. */
async function discard(store: RequestStore, ids: string[]): Promise<void> {
	if (!ids.length) return;
	try {
		await store.deleteFiles(ids);
	} catch (e) {
		console.error(`[site-requests] Could not delete orphaned uploads ${ids.join(', ')}:`, e);
	}
}

function checkText(raw: string): string {
	const text = (raw ?? '').trim();
	if (text.length > MAX_TEXT) throw new RequestError(400, `Up to ${MAX_TEXT} characters, please (${text.length} now).`);
	return text;
}

export async function fileRequest(
	deps: Deps,
	scope: Scope,
	user: AuthedUser,
	input: { text: string; title?: string; where?: string; ui?: boolean; files: File[] }
): Promise<{ id: string; title: string }> {
	if (!canFile(scope))
		throw new RequestError(403, `File new requests on ${deps.config.siteName}, not from a preview.`);
	// A storefront files for its own brand only: the brand comes from its token, never the form.
	const brand = scope.kind === 'storefront' ? scope.brand : null;
	await mayWrite(deps, scope, user);
	const text = checkText(input.text);
	const checked = await checkFiles(input.files);
	// One line, always: the agent prints titles, and a newline could pass for its own output.
	const title = oneLine(oneLine(input.title) || deriveTitle(text, checked.map((f) => f.name)), MAX_TITLE);
	if (!title) throw new RequestError(400, 'Describe the change or attach a screenshot.');
	const files = await upload(deps.store, checked);
	try {
		const { id } = await deps.store.createRequest(
			{ title, body: text, where: cleanWhere(input.where) || null, ui: !!input.ui, brand },
			{ body: text || null, author: authorRef(user), files }
		);
		return { id, title };
	} catch (e) {
		await discard(deps.store, files);
		throw e;
	}
}

/**
 * An admin's event. In order, so a failure leaves nothing half done:
 * 1. check the origin (approve: the site only), the user, the scope and the move;
 *    an approve must name the king's latest preview event, the one the admin saw;
 * 2. check the files without writing anything;
 * 3. move the status, only if it is still what step 1 read (else 409, nothing written);
 * 4. upload the files and write the event. If that fails, the files are deleted
 *    and the status is moved back (best effort, logged when it can't be).
 */
export async function addAdminEvent(
	deps: Deps,
	scope: Scope,
	user: AuthedUser,
	id: string,
	input: { kind: AdminKind; text: string; files: File[]; preview?: string }
): Promise<{ status: Status }> {
	open(scope);
	if (!(ADMIN_KINDS as readonly string[]).includes(input.kind)) throw new RequestError(400, 'Unknown action.');
	if (input.kind === 'approve' && !canApprove(scope))
		throw new RequestError(403, `Send to production from ${deps.config.siteName}, not from a preview.`);
	if (scope.kind === 'preview' && !PREVIEW_KINDS.includes(input.kind))
		throw new RequestError(403, `Do that on ${deps.config.siteName}, not from a preview.`);
	// A storefront's server is not the site: the same actions as a preview, no more.
	if (scope.kind === 'storefront' && !PREVIEW_KINDS.includes(input.kind))
		throw new RequestError(403, `Do that on ${deps.config.siteName}.`);
	await mayWrite(deps, scope, user);
	// Ship-check checks this again before anything ships; refusing here keeps a non-approver
	// from parking the request in `shipping` where no approver can send it.
	if (input.kind === 'approve' && !mayApprove(user.email, await deps.auth.approvers()))
		throw new RequestError(403, 'You are not on the list of people who can send to production.');
	const text = checkText(input.text);
	if ((input.kind === 'comment' || input.kind === 'answer' || input.kind === 'more') && !text && !input.files.length)
		throw new RequestError(400, 'Write something or attach a screenshot.');
	const cur = await getRequest(deps, scope, user, id);
	const was = { status: cur.request.status, waiting_on: cur.request.waiting_on };
	const next = afterAdmin(input.kind, was.status);
	if (!next) throw new RequestError(409, `That isn't possible while the request is ${was.status}.`);
	let body = text;
	if (input.kind === 'approve') {
		if (cur.request.pr_number === null) throw new RequestError(409, 'There is no pull request to send yet.');
		// Pinned to the preview the admin saw: its id, checked here and written by the
		// server as the body's first line, which ship-check reads.
		const latest = latestKingPreview(cur.events);
		if (!latest)
			throw new RequestError(
				409,
				cur.events.some((e) => e.kind === 'preview' && e.king)
					? 'Two previews came in at the same moment. Ask for a new preview.'
					: 'There is no preview to send yet.'
			);
		if (!commitOf(cur.events.find((e) => e.id === latest)?.body))
			throw new RequestError(409, 'This preview does not say which commit it shows. Ask for a new preview.');
		if ((input.preview ?? '') !== latest)
			throw new RequestError(409, 'There is a newer preview. Reload the page and look at it before sending.');
		body = text ? `Preview ${latest}\n${text}` : `Preview ${latest}`;
	}
	const checked = await checkFiles(input.files);
	if (!(await deps.store.casStatus(id, was.status, next)))
		throw new RequestError(409, 'Someone else changed this request just now. Reload and try again.');
	let files: string[] = [];
	try {
		// The status alone doesn't say that no newer preview arrived since step 1.
		if (input.kind === 'approve') {
			const now = await getRequest(deps, scope, user, id);
			if (latestKingPreview(now.events) !== input.preview)
				throw new RequestError(409, 'There is a newer preview. Reload the page and look at it before sending.');
		}
		files = await upload(deps.store, checked);
		await deps.store.appendEvent(id, { kind: input.kind, body: body || null, author: authorRef(user), files });
	} catch (e) {
		await discard(deps.store, files);
		const lost = `[site-requests] ${id}: status moved to ${next.status} but the ${input.kind} event was not written, and it could not be moved back to ${was.status}`;
		try {
			if (!(await deps.store.casStatus(id, next.status, was))) console.error(lost);
		} catch (back) {
			console.error(lost, back);
		}
		throw e;
	}
	return { status: next.status };
}

/** A request's file as a sandboxed response, or null (404). Only files on an
 *  event; a preview or a storefront gets only those of a request it may see. */
export async function fetchFile(deps: Deps, scope: Scope, user: AuthedUser, fileId: string): Promise<Response | null> {
	open(scope);
	await mayRead(deps, user);
	const { store } = deps;
	const file = await store.getFile(fileId);
	if (!file) return null;
	if (scope.kind !== 'main') {
		const found = await store.getRequest(file.requestId);
		if (!found || !canSee(scope, found.request)) return null;
	}
	return new Response(file.bytes as BodyInit, { headers: fileHeaders(file.name, file.type) });
}
