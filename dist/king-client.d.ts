/**
 * The king's client: the king routes (createKingApi) over HTTP with the king token.
 * The same code runs against any site that mounts them, whatever its store.
 * Fetch only, so it runs in Node, Deno or a test without a network.
 */
import type { KingDetail, KingFeed, KingPost, KingSummary, Repos, ShipAnswer } from './king.js';
import type { Status } from './shared.js';
export declare class KingApiError extends Error {
    status: number;
    constructor(status: number, message: string);
}
/** A token goes in a header: one run of printable ASCII, no spaces or newlines. */
export declare const KING_TOKEN_CHARS: RegExp;
export type KingClientOptions = {
    /** The site's origin, e.g. `https://example.com`. */
    baseUrl: string;
    token: string;
    fetch?: typeof fetch;
};
export declare function createKingClient({ baseUrl, token, fetch: f }: KingClientOptions): {
    list: (all?: boolean) => Promise<KingSummary[]>;
    show: (requestId: string) => Promise<KingDetail>;
    file: (fileId: string) => Promise<{
        type: string;
        bytes: Uint8Array<ArrayBuffer>;
    }>;
    post: (requestId: string, input: KingPost) => Promise<{
        ok: true;
        status: Status;
    }>;
    /** The dry run: claims nothing. */
    shipCheck: (requestId: string) => Promise<ShipAnswer>;
    /** Claims the request (shipping -> merging) when `head`, the PR head now, is the approved commit. */
    ship: (requestId: string, head: string) => Promise<ShipAnswer>;
    release: (requestId: string, reason: string) => Promise<{
        ok: true;
        status: Status;
    }>;
    head: () => Promise<string>;
    events: (after: string, wait: number, signal?: AbortSignal) => Promise<KingFeed>;
    repos: () => Promise<Repos>;
};
export type KingClient = ReturnType<typeof createKingClient>;
