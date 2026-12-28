import { type FlowConfig } from './flows.js';
import { type EventKind, type KingKind, type RequestFile, type Status, type WaitingOn } from './shared.js';
import type { RequestAuth, RequestStore } from './store.js';
/** The repository each request's PR lives in: the site's own for brand null, else the brand's. */
export type Repos = {
    site: string;
    brands?: Record<string, string>;
};
export type KingApiConfig<E> = {
    store: RequestStore;
    auth: Pick<RequestAuth<E>, 'kingId' | 'approvers'>;
    config: FlowConfig;
    /** Whether the call carries the king's token. The site compares it (kingTokenOk). */
    isKing(event: E): Promise<boolean>;
    repos: Repos;
    /** True on a preview deployment: every king route answers 404. Required. */
    isPreview: boolean;
    /** How often the events feed looks again while it waits (ms, default 2000). */
    pollMs?: number;
};
export type KingSummary = {
    id: string;
    title: string;
    status: Status;
    waiting_on: WaitingOn;
    date_created: string;
    date_updated: string | null;
    /** The author's email (or name): the king is not a preview. */
    author: string | null;
    brand: string | null;
    /** owner/name, or null for a brand with no repository configured: the king must not guess. */
    repo: string | null;
    pr_number: number | null;
    preview_url: string | null;
    ui: boolean;
};
export type KingEvent = {
    id: string;
    kind: EventKind;
    body: string | null;
    date_created: string;
    author: string | null;
    king: boolean;
    files: RequestFile[];
};
export type KingDetail = {
    request: KingSummary & {
        body: string;
        where: string | null;
    };
    events: KingEvent[];
};
export type KingFeedEvent = Omit<KingEvent, 'body' | 'files'> & {
    request: string;
    title: string;
};
export type KingFeed = {
    events: KingFeedEvent[];
    cursor: string;
};
export type KingPost = {
    kind: KingKind;
    body?: string;
    status?: Status;
    /** preview only: */
    sha?: string;
    pr?: number;
    preview?: string;
};
export type ShipAnswer = {
    ok: true;
    repo: string;
    pr: number;
    sha: string;
} | {
    ok: false;
    reason: string;
};
/** The longest a feed call waits for something new. Under nginx's default 60 s proxy timeout. */
export declare const MAX_WAIT_S = 50;
/** Ship-check refuses past this many events: check by hand. */
export declare const SHIP_EVENTS_LIMIT = 500;
/** At least this long, or the token is refused whatever is sent. */
export declare const MIN_KING_TOKEN = 32;
/**
 * Whether `request` carries `Authorization: Bearer <token>`. Both sides are hashed
 * (SHA-256) and the digests compared in constant time. An unset or short token refuses everything.
 */
export declare function kingTokenOk(request: Request, token: string | null | undefined): Promise<boolean>;
/** A bad repository name fails at start-up. */
export declare function checkRepos(repos: Repos): void;
export declare const repoOf: (repos: Repos, brand: string | null) => string | null;
export declare function kingFlows({ store, auth, config, repos, pollMs }: Omit<KingApiConfig<unknown>, 'isKing' | 'isPreview'>): {
    list(all: boolean): Promise<KingSummary[]>;
    show(id: string): Promise<KingDetail>;
    file(id: string): Promise<Response | null>;
    /**
     * A king event. In order: check everything, move the status by compare-and-set (409 if it moved),
     * then for a preview link the PR and URL, then write the event. A failure after the move undoes it.
     */
    post(id: string, input: KingPost): Promise<{
        status: Status;
    }>;
    /** The dry run: whether the request may ship, and what. Claims nothing. */
    shipCheck(id: string): Promise<ShipAnswer>;
    /**
     * Ship-check that claims (S4): only when the check passes, `head` is the approved preview's commit (the
     * PR head the king just read), and the status is still shipping does it move to merging. Then it checks
     * again on what the store now holds, and gives the request back unless the answer is the same.
     */
    ship(id: string, head: string): Promise<ShipAnswer>;
    /** The way out of merging when the merge did not happen: back to shipping, with the reason on the timeline. */
    release(id: string, reason: string): Promise<{
        status: Status;
    }>;
    /** The cursor at the end of the feed: where a new watcher starts. */
    head(): Promise<string>;
    /**
     * Everything not by the king after `after`, waiting up to `waitMs` for something to come. The king's own
     * events are skipped, but the cursor still moves past them. An empty answer still gives a cursor.
     */
    feed(after: string | undefined, waitMs: number, signal?: AbortSignal): Promise<KingFeed>;
};
type KingEventArg = {
    request: Request;
    params: Partial<Record<string, string>>;
};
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
export declare function createKingApi<E extends KingEventArg>(api: KingApiConfig<E>): {
    list: (event: E) => Promise<Response>;
    show: (event: E) => Promise<Response>;
    post: (event: E) => Promise<Response>;
    shipCheck: (event: E) => Promise<Response>;
    ship: (event: E) => Promise<Response>;
    release: (event: E) => Promise<Response>;
    file: (event: E) => Promise<Response>;
    events: (event: E) => Promise<Response>;
    repos: (event: E) => Promise<Response>;
};
export {};
