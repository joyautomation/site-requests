/**
 * Site requests: the pieces the browser and the server share.
 * Pure functions and constants only, so the UI's preview and the server's
 * check can never disagree, and a test can pin them.
 */

export const MAX_TEXT = 4000;
export const MAX_TITLE = 200;
export const MAX_WHERE = 200;
export const MAX_FILES = 6;
export const MAX_FILE = 5 * 1024 * 1024;
/** All attachments together on one post from a preview's bar. It sends them as
 *  base64 JSON (4/3 the size), so it carries less than the site's own form. */
export const MAX_REMOTE_TOTAL = 15 * 1024 * 1024;
export const remoteTotalNote = (site: string) =>
	`From a preview, attachments can add up to ${MAX_REMOTE_TOTAL / 1048576} MB in all. Attach bigger ones on ${site}.`;
/** For the file picker. The server still sniffs every file. */
export const ATTACH_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,application/pdf';

export const STATUSES = [
	'new',
	'working',
	'question',
	'preview',
	'shipping',
	/** The king's ship-check has claimed it and is merging: only comments until the king says live or releases it. */
	'merging',
	'live',
	'reverting',
	'reverted',
	'dropped',
	'declined'
] as const;
export type Status = (typeof STATUSES)[number];
export type WaitingOn = 'admin' | 'king' | 'none';

/** Words an admin sees for each status. */
export const STATUS_LABEL: Record<Status, string> = {
	new: 'Filed',
	working: 'Working on it',
	question: 'Question for you',
	preview: 'Ready to review',
	shipping: 'Going to production',
	merging: 'Going to production',
	live: 'Live',
	reverting: 'Reverting',
	reverted: 'Reverted',
	dropped: 'Dropped',
	declined: 'Not doing this'
};

/** What an admin can post from the site. */
export const ADMIN_KINDS = ['comment', 'answer', 'more', 'approve', 'drop', 'revert', 'reopen'] as const;
export type AdminKind = (typeof ADMIN_KINDS)[number];
/** All a preview's bar may post: the PR's own code runs there, so it can't revert or reopen. */
export const PREVIEW_KINDS: readonly AdminKind[] = ['comment', 'answer', 'more', 'drop'];
/** What the king posts (the king CLI), shown in the same timeline. */
export const KING_KINDS = ['status', 'question', 'reply', 'preview', 'live', 'declined'] as const;
export type EventKind = 'filed' | AdminKind | (typeof KING_KINDS)[number];

const CLOSED: Status[] = ['reverted', 'dropped', 'declined'];
/** `shipping` too: an approve that turns out stale can't be merged, and the admin must be able to get out. */
const OPEN_FOR_DROP: Status[] = ['new', 'working', 'question', 'preview', 'shipping'];

/** The state after an admin's event, or null when that event is not allowed now.
 *  Every admin event hands the request to the king; the king hands it back
 *  (question, preview) or closes it. */
export function afterAdmin(kind: AdminKind, status: Status): { status: Status; waiting_on: WaitingOn } | null {
	const king = (s: Status) => ({ status: s, waiting_on: 'king' as const });
	switch (kind) {
		case 'comment':
			return CLOSED.includes(status) ? null : king(status);
		case 'answer':
			return status === 'question' ? king('working') : null;
		case 'more':
			return status === 'preview' || status === 'shipping' ? king('working') : null;
		case 'approve':
			return status === 'preview' ? king('shipping') : null;
		case 'drop':
			return OPEN_FOR_DROP.includes(status) ? king('dropped') : null;
		case 'revert':
			return status === 'live' ? king('reverting') : null;
		case 'reopen':
			return CLOSED.includes(status) ? king('new') : null;
	}
}

export type KingKind = (typeof KING_KINDS)[number];

/** Who a request waits on in each status, once the king has moved it there. */
export const WAITING: Record<Status, WaitingOn> = {
	new: 'king',
	working: 'king',
	question: 'admin',
	preview: 'admin',
	shipping: 'king',
	merging: 'king',
	live: 'none',
	reverting: 'king',
	reverted: 'none',
	dropped: 'none',
	declined: 'none'
};

/** The status each king kind moves to by itself; `status` and `reply` keep it unless told. */
export const KING_IMPLIED: Partial<Record<KingKind, Status>> = {
	question: 'question',
	preview: 'preview',
	live: 'live',
	declined: 'declined'
};

const KING_FROM: Record<'question' | 'preview' | 'live' | 'declined', Status[]> = {
	question: ['new', 'working', 'question', 'preview'],
	// From shipping too: a new preview voids the approve, and the admin must look again.
	preview: ['new', 'working', 'question', 'preview', 'shipping'],
	// Only after the ship route claimed the request (S4).
	live: ['merging'],
	declined: ['new', 'working', 'question', 'preview', 'shipping']
};
/** Where `status` or `reply` may move a request with an explicit status. Everything else has its own kind,
 *  `shipping` is the admin's (approve) and `merging` the ship route's. */
const KING_SET: Partial<Record<Status, Status[]>> = {
	// merging: the merge failed after the claim (CI red, conflict, head moved).
	working: ['new', 'question', 'preview', 'shipping', 'merging'],
	reverted: ['reverting'],
	// The king did not revert after all.
	live: ['reverting']
};

/**
 * The state after a king event, or null when it is not allowed now. `to` is the
 * status the king asked for (`--status`); a kind that implies one must not ask for another.
 * Every king event sets `waiting_on` from the status it leaves the request in.
 */
export function afterKing(kind: KingKind, from: Status, to?: Status): { status: Status; waiting_on: WaitingOn } | null {
	if (to !== undefined && !(STATUSES as readonly string[]).includes(to)) return null;
	const at = (s: Status) => ({ status: s, waiting_on: WAITING[s] });
	switch (kind) {
		case 'question':
		case 'preview':
		case 'live':
		case 'declined': {
			const implied = KING_IMPLIED[kind]!;
			if (to !== undefined && to !== implied) return null;
			return KING_FROM[kind].includes(from) ? at(implied) : null;
		}
		case 'status':
		case 'reply':
			if (to === undefined || to === from) return at(from);
			return KING_SET[to]?.includes(from) ? at(to) : null;
	}
	return null;
}

/** The admin actions to offer as buttons for a status (comment is the reply box, always there while open). */
export const actionsFor = (status: Status): AdminKind[] =>
	(['answer', 'more', 'approve', 'drop', 'revert', 'reopen'] as const).filter(
		(k) => afterAdmin(k, status) !== null
	);

/** Button words. */
export const ACTION_LABEL: Record<AdminKind, string> = {
	comment: 'Reply',
	answer: 'Answer',
	more: 'More changes',
	approve: 'Send to production',
	drop: 'Drop',
	revert: 'Revert',
	reopen: 'Reopen'
};

/** The browser's "where" hint as one line: control and format characters
 *  become spaces, angle brackets and backticks go, cut at MAX_WHERE. */
export function cleanWhere(raw: string | null | undefined): string {
	return (raw ?? '')
		.replace(/[\p{Cc}\p{Cf}\u0085\u2028\u2029]/gu, ' ')
		.replace(/[<>`]/g, '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, MAX_WHERE)
		.trim();
}

/** One line of plain text: control, format and line-separator characters
 *  (newlines, CR, ESC, bidi marks) become spaces, runs of space collapse.
 *  Titles go through this on the server and again in the king CLI, so
 *  a title can never start a new line in the agent's output. */
export function oneLine(raw: string | null | undefined, max = Infinity): string {
	return (raw ?? '')
		.replace(/[\p{Cc}\p{Cf}\u0085\u2028\u2029]/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, max)
		.trim();
}

export const TITLE_CUT = 80;

/** A request's title when none is typed: the first line, or its first
 *  sentence when shorter, cut near TITLE_CUT on a word boundary. Same rule as
 *  Queen's request composer. */
export function deriveTitle(text: string, files: string[] = [], cut = TITLE_CUT): string {
	const line =
		text
			.split('\n')
			.map((l) => l.trim())
			.find((l) => l.length > 0) ?? '';
	if (!line) {
		const f = files.find((n) => n && n.trim());
		return f
			? `Request with ${files.length > 1 ? `${files.length} attachments` : f.trim().slice(0, 60)}`
			: '';
	}
	const m = /^(.{3,}?[.!?])(?=\s|$)/.exec(line);
	let s = m && m[1].length < line.length ? m[1] : line;
	s = s.replace(/[.!?:;,]+$/, '').trim() || line;
	if (s.length <= cut) return s;
	const head = s.slice(0, cut + 1);
	const sp = head.lastIndexOf(' ');
	const word = sp >= Math.floor(cut / 2) ? head.slice(0, sp) : s.slice(0, cut);
	return word.replace(/[\s.,;:!?-]+$/, '') + '…';
}

/** Oldest first. A tie in time keeps the order given, which for a store is the order written.
 *  The pin and ship-check both order events this way, so they can't disagree. */
export const inOrder = <E extends { date_created: string }>(events: E[]): E[] =>
	[...events].sort((a, b) => Date.parse(a.date_created) - Date.parse(b.date_created));

/** The whole second an event is from. A store may keep no finer time, so events of one second are
 *  treated as having no order wherever an order would let something ship. */
export const secondOf = (e: { date_created: string }) => Math.floor(Date.parse(e.date_created) / 1000);

/** The one event of the latest second: 'tie' when several share it, or a date can't be read. Null for none. */
export function latestOf<E extends { date_created: string }>(events: E[]): E | 'tie' | null {
	if (!events.length) return null;
	const seconds = events.map(secondOf);
	if (seconds.some(Number.isNaN)) return 'tie';
	const max = Math.max(...seconds);
	const last = events.filter((_, i) => seconds[i] === max);
	return last.length === 1 ? last[0] : 'tie';
}

/** The id of the king's latest `preview` event: the one an approve is for. The page sends it with
 *  Send to production, and the server refuses (409) unless it is still the latest. Null when there is
 *  none, or two share the latest second (nobody can say which one the admin saw). */
export function latestKingPreview(
	events: { id: string; kind: string; king: boolean; date_created: string }[]
): string | null {
	const last = latestOf(events.filter((e) => e.kind === 'preview' && e.king));
	return last && last !== 'tie' ? last.id : null;
}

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
export type RequestFile = { id: string; name: string; type: string };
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
export type RequestDetail = RequestSummary & { body: string; where: string | null; ui: boolean };
/** A preview origin is told no email or name. */
export type Session = { admin: true; email?: string; name?: string | null; waiting: number };

/** The first line of a king `preview` event: the commit the preview shows. */
export const COMMIT_LINE = /^Commit ([0-9a-f]{40})$/;

/** The commit a preview event's body names, or null. Only its first line counts. */
export function commitOf(body: string | null | undefined): string | null {
	const first = (body ?? '').split('\n')[0].replace(/\r$/, '');
	return COMMIT_LINE.exec(first)?.[1] ?? null;
}

/** A commit the preview bar names (`?commit=`): 7 to 40 hex characters. A shorter one could match nearly anything. */
export const SEEN_COMMIT = /^[0-9a-f]{7,40}$/;

/** Whether the commit the admin looked at (`seen`, possibly abbreviated) is the latest preview's full `latest`.
 *  Anything that is not 7 to 40 hex characters matches nothing. */
export function commitMatches(seen: string, latest: string): boolean {
	const s = seen.trim().toLowerCase();
	return SEEN_COMMIT.test(s) && latest.toLowerCase().startsWith(s);
}
