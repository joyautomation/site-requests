/**
 * The two adapters a site writes: where requests are stored, and who is asking.
 * `runStoreContract` (./contract) proves a store.
 */
import type { Approvers } from './agent.js';
import type { EventKind, Status, WaitingOn } from './shared.js';
export type AuthorRef = {
    id: string;
    email: string | null;
    name: string | null;
};
export type AuthedUser = AuthorRef & {
    email: string;
    role: 'admin' | 'king';
};
export type StoredRequest = {
    id: string;
    title: string;
    body: string;
    where: string | null;
    ui: boolean;
    /** The storefront it is about; null for the site itself. */
    brand: string | null;
    status: Status;
    waiting_on: WaitingOn;
    date_created: string;
    date_updated: string | null;
    author: AuthorRef;
    pr_number: number | null;
    preview_url: string | null;
};
/** An event body can exceed MAX_TEXT: the server adds a line to an approve. Don't cap the column at it. */
export type StoredEvent = {
    /** A lowercase UUID: an approve names its preview event by it. */
    id: string;
    kind: EventKind;
    body: string | null;
    date_created: string;
    author: AuthorRef;
    files: {
        id: string;
        name: string;
        type: string;
    }[];
};
/** One entry of the feed across all requests. */
export type FeedEvent = StoredEvent & {
    requestId: string;
};
/** `cursor` is a string the store made: opaque to callers, passed back as `after`. */
export type EventPage = {
    events: FeedEvent[];
    cursor: string;
};
export type NewRequest = Pick<StoredRequest, 'title' | 'body' | 'where' | 'ui' | 'brand'>;
export type NewEvent = {
    kind: EventKind;
    body: string | null;
    author: AuthorRef;
    files: string[];
};
export type ListQuery = {
    open?: boolean;
    pr?: number;
    waitingOn?: WaitingOn;
    brand?: string | null;
    limit?: number;
};
/**
 * Append-only: there is no way to change or delete an event. Status starts at
 * `new`, waiting on `king`, and moves only through `casStatus`.
 */
export interface RequestStore {
    /** The request and its `filed` event, both or neither. */
    createRequest(request: NewRequest, filed: Omit<NewEvent, 'kind'>): Promise<{
        id: string;
    }>;
    /** Newest activity first, at most `limit`. `open` leaves out reverted, dropped and declined. */
    listRequests(query: ListQuery): Promise<StoredRequest[]>;
    /** All events, oldest first (ties keep the order written). Null for an unknown or malformed id. */
    getRequest(id: string): Promise<{
        request: StoredRequest;
        events: StoredEvent[];
    } | null>;
    /**
     * Every request's events, `filed` included, at most `limit`, in write order, starting after
     * the position `after` names; from the oldest without it. `cursor` names the position after the
     * last event returned, and is given on an empty page too. A short page does not mean the end; an
     * empty one does. Throws `BadCursorError` (./errors) for an `after` this store did not make, and only
     * for that (any other failure must not look like a bad cursor: the king's watcher would skip ahead).
     * Throws for a `limit` that is not an integer of at least 1 (an empty page means the end, so a bad
     * limit must not look like one).
     *
     * An event must never appear behind a cursor already handed out. In SQL a bare sequence or
     * timestamp can commit out of order: serialize event writes (e.g. an advisory transaction lock).
     * For the king's routes only: it reads across requests, past any preview scope.
     */
    listEvents(query: {
        after?: string;
        limit: number;
    }): Promise<EventPage>;
    /** Compare-and-set, atomically: true only if the status was still `expected` and was moved. */
    casStatus(id: string, expected: Status, next: {
        status: Status;
        waiting_on: WaitingOn;
    }): Promise<boolean>;
    /** Throws, writing nothing, for an unknown request or a file that is unknown or already on an event. */
    appendEvent(requestId: string, event: NewEvent): Promise<StoredEvent>;
    setPreview(id: string, preview: {
        pr_number: number;
        preview_url: string;
    }): Promise<void>;
    /** Stores an upload that is on no event yet. */
    putFile(file: {
        name: string;
        type: string;
        bytes: Uint8Array;
    }): Promise<string>;
    /** Null unless the file is on an event; `requestId` is that event's request. */
    getFile(id: string): Promise<{
        name: string;
        type: string;
        bytes: Uint8Array | ReadableStream;
        requestId: string;
    } | null>;
    /** Best effort, for uploads a failed write left behind. A file on an event is never deleted. */
    deleteFiles(ids: string[]): Promise<void>;
    /** How many requests wait on an admin. */
    waitingCount(): Promise<number>;
}
/**
 * Who is asking. `Context` is whatever the server framework hands a request
 * handler; the package only passes it through.
 */
export interface RequestAuth<Context = Request> {
    /** The signed-in admin, or null (401). */
    admin(context: Context): Promise<AuthedUser | null>;
    /** Re-checks a user against the source of truth before every write: why they are refused, or null.
     *  The reason is shown to that user. */
    reject(user: AuthedUser): Promise<string | null>;
    /** The king's author id. An event is the king's when its author id is this one, never by email or name. */
    kingId(): Promise<string>;
    /** Whose approve counts, for ship-check. An empty allow list means nothing ships. */
    approvers(): Promise<Approvers>;
    /** An optional non-secret cookie that only decides whether the Request button loads. */
    hint?: {
        set(context: Context): void;
        clear(context: Context): void;
    };
}
