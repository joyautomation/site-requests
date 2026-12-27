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
 */
import { RequestError } from './errors.js';
import * as flows from './flows.js';
import { filesOf, formOf } from './form.js';
import { checkOrigins, scopeOf, type Scope } from './scope.js';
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
};

const PRIVATE = { 'cache-control': 'private, no-store' };
const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status, headers: PRIVATE });
const ok = (body: object) => Response.json(body, { headers: PRIVATE });

export function createRequestApi<E extends ApiEvent>({ store, auth, config, isPreview }: ApiConfig<E>) {
	const deps: flows.Deps = { store, auth, config };
	checkOrigins(config);

	const handler =
		(fn: (event: E, scope: Scope, user: AuthedUser) => Promise<Response>) =>
		async (event: E): Promise<Response> => {
			try {
				if (isPreview) return fail(404, 'Not found');
				const scope = scopeOf(event.request, config);
				if (scope.kind === 'other') return fail(403, 'Requests from this origin are not allowed.');
				const user = await auth.admin(event);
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
			if (scope.kind !== 'main') return fail(403, `File new requests on ${config.siteName}, not from a preview.`);
			const f = await formOf(request, config.siteName);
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
			const f = await formOf(request, config.siteName);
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
