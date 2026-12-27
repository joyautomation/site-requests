/** Site requests, the agent's pure pieces: ship-check and safe printing. */
import { COMMIT_LINE, commitOf } from './shared.js';
export { COMMIT_LINE };
export declare const SHA: RegExp;
/** The first line of an `approve` event, written by the server (never the
 *  admin's text): the id of the king's preview event the admin approved. */
export declare const PREVIEW_LINE: RegExp;
/** The preview event id an approve's body names, or null. Only its first line counts. */
export declare function approvedPreviewOf(body: string | null | undefined): string | null;
/** The body of a `preview` event: the commit line, then the king's text. */
export declare const previewBody: (sha: string, text: string) => string;
export { commitOf };
/** Whether this email may send to production: on the allow list and not on the deny list.
 *  Same normalising as ship-check (trim, lower case, empty entries dropped). */
export declare function mayApprove(email: string | null | undefined, approvers: Approvers): boolean;
/** An admin's text for the terminal: control and format characters (ESC, CR,
 *  bidi marks) become spaces and every line starts with "> ", so no line of
 *  it can pass for the script's own output. */
export declare function quoteBody(body: string | null | undefined): string[];
/** A title, email, file name or kind from the store, as one safe line. */
export declare const safe: (s: string | null | undefined, max?: number) => string;
export type ShipEvent = {
    id: string;
    kind: string;
    body: string | null;
    date_created: string;
    /** The author's user id; null when unknown. */
    user: string | null;
    /** The author's email; null when unknown. Checked against the approver lists. */
    email: string | null;
};
/** Who may approve: `allow` must name the approver's email, `deny` must not.
 *  The king CLI reads them from the site's API. */
export type Approvers = {
    allow: string[];
    deny: string[];
};
/** A comma-separated list of emails from the environment: trimmed, lowercased,
 *  empty entries dropped (so "," is an empty list). */
export declare const emailList: (raw: string | null | undefined) => string[];
/** Admin events that take back or change what an approve said. */
export declare const UNDOES_APPROVE: string[];
export type ShipResult = {
    ok: true;
    pr: number;
    sha: string;
} | {
    ok: false;
    reason: string;
};
/**
 * Whether the king may merge now, and what: the request is `shipping`, the
 * latest `approve` is by an admin (not the king) whose email is on the
 * approver list and not on the deny list, it comes strictly after the king's
 * latest `preview`, its `Preview <id>` line names that very preview (the one
 * the admin saw), that preview names its commit, and no more, drop, reopen or
 * revert came at or after the approve. Two previews or two approves in the
 * latest second refuse. The king then
 * merges with `gh pr merge <pr> --match-head-commit <sha>`, so a push after
 * the approval can't ride along. Anything unclear fails closed.
 */
/** `events` in the order written (the store's order); ties in time rely on it. */
export declare function shipCheck(req: {
    status: string;
    pr_number: number | null;
}, events: ShipEvent[], kingId: string, approvers: Approvers): ShipResult;
