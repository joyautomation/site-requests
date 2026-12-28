import * as flows from './flows.js';
import type { AuthedUser, RequestAuth, RequestStore } from './store.js';
type ApiEvent = {
    request: Request;
    params: Partial<Record<string, string>>;
};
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
    auth: Omit<RequestAuth<E>, 'admin'> & {
        admin(event: E, brand: string): Promise<AuthedUser | null>;
    };
};
export declare function createRequestApi<E extends ApiEvent>(api: ApiConfig<E>): {
    session: (event: E) => Promise<Response>;
    list: (event: E) => Promise<Response>;
    file: (event: E) => Promise<Response>;
    get: (event: E) => Promise<Response>;
    event: (event: E) => Promise<Response>;
    fileProxy: (event: E) => Promise<Response>;
};
export declare function createStorefrontApi<E extends ApiEvent>(api: StorefrontApiConfig<E>): {
    session: (event: E) => Promise<Response>;
    list: (event: E) => Promise<Response>;
    file: (event: E) => Promise<Response>;
    get: (event: E) => Promise<Response>;
    event: (event: E) => Promise<Response>;
    fileProxy: (event: E) => Promise<Response>;
};
export {};
