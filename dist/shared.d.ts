/**
 * Site requests: the pieces the browser and the server share.
 * Pure functions and constants only, so the UI's preview and the server's
 * check can never disagree, and a test can pin them.
 */
export declare const MAX_TEXT = 4000;
export declare const MAX_TITLE = 200;
export declare const MAX_WHERE = 200;
export declare const MAX_FILES = 6;
export declare const MAX_FILE: number;
/** All attachments together on one post from a preview's bar. It sends them as
 *  base64 JSON (4/3 the size), so it carries less than the site's own form. */
export declare const MAX_REMOTE_TOTAL: number;
export declare const remoteTotalNote: (site: string) => string;
/** For the file picker. The server still sniffs every file. */
export declare const ATTACH_ACCEPT = "image/png,image/jpeg,image/gif,image/webp,application/pdf";
export declare const STATUSES: readonly ["new", "working", "question", "preview", "shipping", "merging", "live", "reverting", "reverted", "dropped", "declined"];
export type Status = (typeof STATUSES)[number];
export type WaitingOn = 'admin' | 'king' | 'none';
/** Words an admin sees for each status. */
export declare const STATUS_LABEL: Record<Status, string>;
/** What an admin can post from the site. */
export declare const ADMIN_KINDS: readonly ["comment", "answer", "more", "approve", "drop", "revert", "reopen"];
export type AdminKind = (typeof ADMIN_KINDS)[number];
/** All a preview's bar may post: the PR's own code runs there, so it can't revert or reopen. */
export declare const PREVIEW_KINDS: readonly AdminKind[];
/** What the king posts (the king CLI), shown in the same timeline. */
export declare const KING_KINDS: readonly ["status", "question", "reply", "preview", "live", "declined"];
export type EventKind = 'filed' | AdminKind | (typeof KING_KINDS)[number];
/** The state after an admin's event, or null when that event is not allowed now.
 *  Every admin event hands the request to the king; the king hands it back
 *  (question, preview) or closes it. */
export declare function afterAdmin(kind: AdminKind, status: Status): {
    status: Status;
    waiting_on: WaitingOn;
} | null;
export type KingKind = (typeof KING_KINDS)[number];
/** Who a request waits on in each status, once the king has moved it there. */
export declare const WAITING: Record<Status, WaitingOn>;
/** The status each king kind moves to by itself; `status` and `reply` keep it unless told. */
export declare const KING_IMPLIED: Partial<Record<KingKind, Status>>;
/**
 * The state after a king event, or null when it is not allowed now. `to` is the
 * status the king asked for (`--status`); a kind that implies one must not ask for another.
 * Every king event sets `waiting_on` from the status it leaves the request in.
 */
export declare function afterKing(kind: KingKind, from: Status, to?: Status): {
    status: Status;
    waiting_on: WaitingOn;
} | null;
/** The admin actions to offer as buttons for a status (comment is the reply box, always there while open). */
export declare const actionsFor: (status: Status) => AdminKind[];
/** Button words. */
export declare const ACTION_LABEL: Record<AdminKind, string>;
/** The browser's "where" hint as one line: control and format characters
 *  become spaces, angle brackets and backticks go, cut at MAX_WHERE. */
export declare function cleanWhere(raw: string | null | undefined): string;
/** One line of plain text: control, format and line-separator characters
 *  (newlines, CR, ESC, bidi marks) become spaces, runs of space collapse.
 *  Titles go through this on the server and again in the king CLI, so
 *  a title can never start a new line in the agent's output. */
export declare function oneLine(raw: string | null | undefined, max?: number): string;
export declare const TITLE_CUT = 80;
/** A request's title when none is typed: the first line, or its first
 *  sentence when shorter, cut near TITLE_CUT on a word boundary. Same rule as
 *  Queen's request composer. */
export declare function deriveTitle(text: string, files?: string[], cut?: number): string;
/** Oldest first. A tie in time keeps the order given, which for a store is the order written.
 *  The pin and ship-check both order events this way, so they can't disagree. */
export declare const inOrder: <E extends {
    date_created: string;
}>(events: E[]) => E[];
/** The whole second an event is from. A store may keep no finer time, so events of one second are
 *  treated as having no order wherever an order would let something ship. */
export declare const secondOf: (e: {
    date_created: string;
}) => number;
/** The one event of the latest second: 'tie' when several share it, or a date can't be read. Null for none. */
export declare function latestOf<E extends {
    date_created: string;
}>(events: E[]): E | 'tie' | null;
/** The id of the king's latest `preview` event: the one an approve is for. The page sends it with
 *  Send to production, and the server refuses (409) unless it is still the latest. Null when there is
 *  none, or two share the latest second (nobody can say which one the admin saw). */
export declare function latestKingPreview(events: {
    id: string;
    kind: string;
    king: boolean;
    date_created: string;
}[]): string | null;
/** API shapes. */
export type RequestSummary = {
    id: string;
    title: string;
    status: Status;
    waiting_on: WaitingOn;
    date_created: string;
    date_updated: string | null;
    author: string | null;
    pr_number: number | null;
    preview_url: string | null;
    /** The storefront the request is about (its PR is in that storefront's repository); null for the site itself. */
    brand: string | null;
};
export type RequestFile = {
    id: string;
    name: string;
    type: string;
};
/** One line of a request's timeline. */
export type TimelineEvent = {
    id: string;
    kind: EventKind;
    body: string | null;
    author: string | null;
    /** True for the king bot's events, decided by the server from the author id. */
    king: boolean;
    date_created: string;
    files: RequestFile[];
};
export type RequestDetail = RequestSummary & {
    body: string;
    where: string | null;
    ui: boolean;
};
/** A preview origin is told no email or name. */
export type Session = {
    admin: true;
    email?: string;
    name?: string | null;
    waiting: number;
};
/** The first line of a king `preview` event: the commit the preview shows. */
export declare const COMMIT_LINE: RegExp;
/** The commit a preview event's body names, or null. Only its first line counts. */
export declare function commitOf(body: string | null | undefined): string | null;
/** A commit the preview bar names (`?commit=`): 7 to 40 hex characters. A shorter one could match nearly anything. */
export declare const SEEN_COMMIT: RegExp;
/** Whether the commit the admin looked at (`seen`, possibly abbreviated) is the latest preview's full `latest`.
 *  Anything that is not 7 to 40 hex characters matches nothing. */
export declare function commitMatches(seen: string, latest: string): boolean;
