import * as flows from './flows.js';
import type { RequestAuth, RequestStore } from './store.js';
type ApiEvent = {
    request: Request;
    params: Partial<Record<string, string>>;
};
export type ApiConfig<E> = {
    store: RequestStore;
    auth: RequestAuth<E>;
    config: flows.FlowConfig;
};
export declare function createRequestApi<E extends ApiEvent>({ store, auth, config }: ApiConfig<E>): {
    session: (event: E) => Promise<Response>;
    list: (event: E) => Promise<Response>;
    file: (event: E) => Promise<Response>;
    get: (event: E) => Promise<Response>;
    event: (event: E) => Promise<Response>;
    fileProxy: (event: E) => Promise<Response>;
};
export {};
