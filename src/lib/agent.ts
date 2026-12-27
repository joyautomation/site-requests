/** Site requests, the agent's pure pieces: ship-check and safe printing. */
import { COMMIT_LINE, commitOf, inOrder, latestOf, oneLine, secondOf } from './shared.js';

export { COMMIT_LINE };

export const SHA = /^[0-9a-f]{40}$/;

/** The first line of an `approve` event, written by the server (never the
 *  admin's text): the id of the king's preview event the admin approved. */
export const PREVIEW_LINE = /^Preview ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** The preview event id an approve's body names, or null. Only its first line counts. */
export function approvedPreviewOf(body: string | null | undefined): string | null {
	const first = (body ?? '').split('\n')[0].replace(/\r$/, '');
	return PREVIEW_LINE.exec(first)?.[1] ?? null;
}

/** The body of a `preview` event: the commit line, then the king's text. */
export const previewBody = (sha: string, text: string) => `Commit ${sha}\n${text}`.trim();

export { commitOf };

/** Whether this email may send to production: on the allow list and not on the deny list.
 *  Same normalising as ship-check (trim, lower case, empty entries dropped). */
export function mayApprove(email: string | null | undefined, approvers: Approvers): boolean {
	const norm = (l: string[]) => l.map((e) => e.trim().toLowerCase()).filter(Boolean);
	const e = (email ?? '').trim().toLowerCase();
	return !!e && norm(approvers.allow).includes(e) && !norm(approvers.deny).includes(e);
}

/** An admin's text for the terminal: control and format characters (ESC, CR,
 *  bidi marks) become spaces and every line starts with "> ", so no line of
 *  it can pass for the script's own output. */
export function quoteBody(body: string | null | undefined): string[] {
	return (body ?? '')
		.replace(/\r\n?/g, '\n')
		.split(/[\n\u0085\u2028\u2029]/)
		.map((l) => `> ${l.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trimEnd()}`);
}

/** A title, email, file name or kind from the store, as one safe line. */
export const safe = (s: string | null | undefined, max = 200) => oneLine(s, max);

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
export type Approvers = { allow: string[]; deny: string[] };

/** A comma-separated list of emails from the environment: trimmed, lowercased,
 *  empty entries dropped (so "," is an empty list). */
export const emailList = (raw: string | null | undefined): string[] =>
	(raw ?? '')
		.split(',')
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean);

/** Admin events that take back or change what an approve said. */
export const UNDOES_APPROVE = ['more', 'drop', 'reopen', 'revert'];
export type ShipResult = { ok: true; pr: number; sha: string } | { ok: false; reason: string };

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
export function shipCheck(
	req: { status: string; pr_number: number | null },
	events: ShipEvent[],
	kingId: string,
	approvers: Approvers
): ShipResult {
	const no = (reason: string): ShipResult => ({ ok: false, reason });
	if (req.status !== 'shipping') return no(`status is ${req.status}, not shipping`);
	if (!Number.isInteger(req.pr_number) || (req.pr_number as number) < 1) return no('the request has no PR number');
	if (!kingId) return no('the king user id is unknown');
	const allow = approvers.allow.map((e) => e.trim().toLowerCase()).filter(Boolean);
	const deny = approvers.deny.map((e) => e.trim().toLowerCase()).filter(Boolean);
	if (!allow.length) return no('no approvers are set (SITE_REQUESTS_APPROVERS)');
	if (events.some((e) => Number.isNaN(Date.parse(e.date_created)))) return no('an event has no readable date');
	const ordered = inOrder(events);
	const approve = latestOf(ordered.filter((e) => e.kind === 'approve'));
	if (!approve) return no('no approve event');
	if (approve === 'tie') return no('two approve events share the latest second');
	const approveAt = ordered.indexOf(approve);
	if (!approve.user) return no('the approve event has no author');
	if (approve.user === kingId) return no('the approve event is by the king');
	const email = (approve.email ?? '').trim().toLowerCase();
	if (!email) return no('the approve event has no author email');
	if (deny.includes(email)) return no(`the approve is by ${safe(email)}, who is on the deny list`);
	if (!allow.includes(email)) return no(`the approve is by ${safe(email)}, who is not an approver`);
	const undone = ordered.find((e) => UNDOES_APPROVE.includes(e.kind) && secondOf(e) >= secondOf(approve));
	if (undone) return no(`a ${undone.kind} event came at or after the approve`);
	const preview = latestOf(ordered.filter((e) => e.kind === 'preview' && e.user === kingId));
	if (!preview) return no('no preview event from the king');
	if (preview === 'tie') return no('two previews share the latest second; post a new preview');
	// The store's write order settles approve against preview within one second.
	if (approveAt < ordered.indexOf(preview)) return no('the approve is not after the latest preview');
	if (approvedPreviewOf(approve.body) !== preview.id) return no('the approve is not for the latest preview');
	const sha = commitOf(preview.body);
	if (!sha) return no('the latest preview has no "Commit <sha>" line');
	return { ok: true, pr: req.pr_number as number, sha };
}
