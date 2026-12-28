/** The URLs the package owns. The UI calls them, so a site mounts them as they are. */
/** A pathname decoded the way SvelteKit decodes it before matching routes
 *  (%25 stays encoded), so `/%61dmin` is `/admin` here too. */
export declare function routePath(pathname: string): string;
export declare const isAdminPath: (pathname: string) => boolean;
/** A SvelteKit route id without its (group) folders, so it compares like a path. */
export declare const routeIdPath: (id: string) => string;
/** Filing a request and posting to one: where the big bodies may go. */
export declare const isRequestsApi: (pathname: string) => boolean;
/** Every API route of this package, and no other: what a preview may call. */
export declare const isPackageApi: (pathname: string) => boolean;
/** Where the king's token routes live (createKingApi). Machine routes: no session, no Origin scope. */
export declare const KING_BASE = "/api/site-requests/king";
/** The king's routes, and no other: the only place the king token is accepted. */
export declare const isKingApi: (pathname: string) => boolean;
