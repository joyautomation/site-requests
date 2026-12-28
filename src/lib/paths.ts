/** The URLs the package owns. The UI calls them, so a site mounts them as they are. */

/** A pathname decoded the way SvelteKit decodes it before matching routes
 *  (%25 stays encoded), so `/%61dmin` is `/admin` here too. */
export function routePath(pathname: string): string {
	return pathname
		.split('%25')
		.map((s) => {
			try {
				return decodeURI(s);
			} catch {
				return s;
			}
		})
		.join('%25');
}

export const isAdminPath = (pathname: string): boolean => {
	const p = routePath(pathname);
	return p === '/admin' || p.startsWith('/admin/');
};

/** A SvelteKit route id without its (group) folders, so it compares like a path. */
export const routeIdPath = (id: string): string => id.replace(/\/\([^/]*\)/g, '') || '/';

/** Filing a request and posting to one: where the big bodies may go. */
export const isRequestsApi = (pathname: string): boolean => {
	const p = routePath(pathname);
	return p === '/admin/api/requests' || p.startsWith('/admin/api/requests/');
};

/** Every API route of this package, and no other: what a preview may call. */
export const isPackageApi = (pathname: string): boolean => {
	const p = routePath(pathname);
	return isRequestsApi(pathname) || p === '/admin/api/session' || p.startsWith('/admin/api/files/');
};

/** Where the king's token routes live (createKingApi). Machine routes: no session, no Origin scope. */
export const KING_BASE = '/api/site-requests/king';

/** The king's routes, and no other: the only place the king token is accepted. */
export const isKingApi = (pathname: string): boolean => {
	const p = routePath(pathname);
	return p === KING_BASE || p.startsWith(`${KING_BASE}/`);
};
