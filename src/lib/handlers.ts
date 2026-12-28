/**
 * The route handlers. A site mounts them at:
 *   GET  /admin/api/session               session
 *   GET  /admin/api/requests              list
 *   POST /admin/api/requests              file
 *   GET  /admin/api/requests/[id]         get
 *   POST /admin/api/requests/[id]/events  event
 *   GET  /admin/api/files/[id]            fileProxy
 *
 * Each one works out the Scope from the request itself and needs a signed-in
 * admin before it touches the store. None relies on the hook for that.
 *
 * createStorefrontApi gives the same six handlers to a storefront's server, which
 * calls from its own host with its own token: the scope is that token's brand,
 * never an Origin, and the admin is whoever the site's auth says the call is for.
 */
import { RequestError } from './errors.js';
import * as flows from './flows.js';
import { filesOf, formOf } from './form.js';
import { canFile, checkOrigins, scopeOf, type Scope } from './scope.js';
import type { AdminKind, Session } from './shared.js';
import type { AuthedUser, RequestAuth, RequestStore } from './store.js';

type ApiEvent = { request: Request; params: Partial<Record<string, string>> };

export type ApiConfig<E> = {
	store: RequestStore;
	auth: RequestAuth<E>;
	config: flows.FlowConfig;
	/** True on a preview deployment: every handler answers 404, whether or not the hook is in place.
	 *  Required, so forgetting it is a type error. */
	isPreview: boolean;
	/** The most a post may carry (default MAX_BODY, about 30 MB). */
	maxBody?: number;
};

export type StorefrontApiConfig<E> = Omit<ApiConfig<E>, 'auth'> & {
	/**
	 * The brand the call's storefront token is for, or null to refuse it (401). Decided
	 * from the token alone, never from the body, a header the storefront sets or a query.
	 */
	brandOf(event: E): Promise<string | null>;
	/**
	 * As RequestAuth, but `admin` is told the token's brand and must answer null unless the
	 * admin's session was issued for that brand: one storefront must never use another's.
	 */
	auth: Omit<RequestAuth<E>, 'admin'> & { admin(event: E, brand: string): Promise<AuthedUser | null> };
};

const PRIVATE = { 'cache-control': 'private, no-store' };
const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status, headers: PRIVATE });
const ok = (body: object) => Response.json(body, { headers: PRIVATE });

export function createRequestApi<E extends ApiEvent>(api: ApiConfig<E>) {
	const { config, auth } = api;
	return build(
		api,
		async (event) => {
			const scope = scopeOf(event.request, config);
			return scope.kind === 'other' ? fail(403, 'Requests from this origin are not allowed.') : scope;
		},
		(event) => auth.admin(event)
	);
}

export function createStorefrontApi<E extends ApiEvent>(api: StorefrontApiConfig<E>) {
	const { auth } = api;
	return build(
		api,
		async (event) => {
			const brand = await api.brandOf(event);
			// Only a real brand name: never the empty string, which a store might read as "any".
			if (typeof brand !== 'string' || !TOKEN_BRAND.test(brand)) return fail(401, 'Storefront token refused.');
			return { kind: 'storefront', brand };
		},
		(event, scope) => (scope.kind === 'storefront' ? auth.admin(event, scope.brand) : Promise.resolve(null))
	);
}

/** A storefront token's brand. Looser than a preview brand (scope.ts PREVIEW_BRAND, no `-`): don't merge the two. */
const TOKEN_BRAND = /^[a-z0-9-]{1,40}$/;

function build<E extends ApiEvent>(
	{ store, auth, config, isPreview, maxBody }: Omit<ApiConfig<E>, 'auth'> & { auth: Omit<RequestAuth<E>, 'admin'> },
	scopeFor: (event: E) => Promise<Scope | Response>,
	adminOf: (event: E, scope: Scope) => Promise<AuthedUser | null>
) {
	const deps: flows.Deps = { store, auth, config };
	checkOrigins(config);
	flows.checkFlowConfig(config);

	const handler =
		(fn: (event: E, scope: Scope, user: AuthedUser) => Promise<Response>) =>
		async (event: E): Promise<Response> => {
			try {
				if (isPreview) return fail(404, 'Not found');
				const scope = await scopeFor(event);
				if (scope instanceof Response) return scope;
				if (scope.kind === 'other') return fail(403, 'Requests from this origin are not allowed.');
				const user = await adminOf(event, scope);
				if (!user) return fail(401, 'Sign in as an admin first.');
				return await fn(event, scope, user);
			} catch (e) {
				if (e instanceof RequestError) return fail(e.status, e.message);
				console.error('[site-requests]', e);
				return fail(500, 'Something went wrong.');
			}
		};

	return {
		session: handler(async (_event, scope, user) => {
			const waiting = await flows.waitingCount(deps, scope, user);
			// The PR's own code can read a preview's answer, so it gets no identity.
			const body: Session =
				scope.kind === 'main' ? { admin: true, email: user.email, name: user.name, waiting } : { admin: true, waiting };
			return ok(body);
		}),
		list: handler(async ({ request }, scope, user) => {
			const q = new URL(request.url).searchParams;
			const pr = /^\d{1,6}$/.test(q.get('pr') ?? '') ? Number(q.get('pr')) : undefined;
			// A store may read 0 as "no filter".
			if (pr === 0) return fail(400, 'No such pull request.');
			return ok({ requests: await flows.listRequests(deps, scope, user, { open: q.get('open') === '1', pr }) });
		}),
		file: handler(async ({ request }, scope, user) => {
			// Refused before the body is read; the flow checks again.
			if (!canFile(scope)) return fail(403, `File new requests on ${config.siteName}, not from a preview.`);
			const f = await formOf(request, config.siteName, maxBody);
			const r = await flows.fileRequest(deps, scope, user, {
				text: String(f.get('text') ?? ''),
				title: String(f.get('title') ?? ''),
				where: String(f.get('where') ?? ''),
				ui: f.get('ui') === '1',
				files: filesOf(f)
			});
			return ok({ ok: true, ...r });
		}),
		get: handler(async ({ params }, scope, user) => ok(await flows.getRequest(deps, scope, user, params.id ?? ''))),
		event: handler(async ({ request, params }, scope, user) => {
			const f = await formOf(request, config.siteName, maxBody);
			const r = await flows.addAdminEvent(deps, scope, user, params.id ?? '', {
				// The flow refuses anything that is not an admin kind.
				kind: String(f.get('kind') ?? '') as AdminKind,
				text: String(f.get('text') ?? ''),
				files: filesOf(f),
				preview: String(f.get('preview') ?? '')
			});
			return ok({ ok: true, ...r });
		}),
		fileProxy: handler(async ({ params }, scope, user) => {
			return (await flows.fetchFile(deps, scope, user, params.id ?? '')) ?? fail(404, 'No such file.');
		})
	};
}
