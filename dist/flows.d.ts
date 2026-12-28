import { type OriginConfig, type Scope } from './scope.js';
import { type AdminKind, type RequestDetail, type RequestSummary, type Status, type TimelineEvent } from './shared.js';
import type { AuthedUser, RequestAuth, RequestStore } from './store.js';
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
export declare function checkFlowConfig(config: FlowConfig): void;
export type Deps = {
    store: RequestStore;
    auth: Pick<RequestAuth, 'reject' | 'kingId' | 'approvers'>;
    config: FlowConfig;
};
/** Only a link to the site, a listed origin or the request's own preview host reaches the page:
 *  the site's for its own requests (brand null); for a storefront's, `pr-N-<brand>.<previewHost>`
 *  when the brand is in `previewBrands`, or its own `storefrontPreviewHosts` host. */
export declare function safePreviewUrl(url: string | null | undefined, config: FlowConfig, brand?: string | null): string | null;
export declare function listRequests(deps: Deps, scope: Scope, user: AuthedUser, query?: {
    open?: boolean;
    pr?: number;
}): Promise<RequestSummary[]>;
/** For the Request button's badge; on a preview it counts that PR's only, on a storefront its brand's. */
export declare function waitingCount(deps: Deps, scope: Scope, user: AuthedUser): Promise<number>;
export declare function getRequest(deps: Deps, scope: Scope, user: AuthedUser, id: string): Promise<{
    request: RequestDetail;
    events: TimelineEvent[];
}>;
export declare function fileRequest(deps: Deps, scope: Scope, user: AuthedUser, input: {
    text: string;
    title?: string;
    where?: string;
    ui?: boolean;
    files: File[];
}): Promise<{
    id: string;
    title: string;
}>;
/**
 * An admin's event. In order, so a failure leaves nothing half done:
 * 1. check the origin (approve: the site only), the user, the scope and the move;
 *    an approve must name the king's latest preview event, the one the admin saw;
 * 2. check the files without writing anything;
 * 3. move the status, only if it is still what step 1 read (else 409, nothing written);
 * 4. upload the files and write the event. If that fails, the files are deleted
 *    and the status is moved back (best effort, logged when it can't be).
 */
export declare function addAdminEvent(deps: Deps, scope: Scope, user: AuthedUser, id: string, input: {
    kind: AdminKind;
    text: string;
    files: File[];
    preview?: string;
}): Promise<{
    status: Status;
}>;
/** A request's file as a sandboxed response, or null (404). Only files on an
 *  event; a preview or a storefront gets only those of a request it may see. */
export declare function fetchFile(deps: Deps, scope: Scope, user: AuthedUser, fileId: string): Promise<Response | null>;
