// UI-only helpers on top of $lib/site-requests/shared (the contract lives there).
import {
	ATTACH_ACCEPT,
	MAX_FILE,
	MAX_FILES,
	type AdminKind,
	type Status
} from '$lib/site-requests/shared';

export const isOpen = (s: Status) => !['reverted', 'dropped', 'declined', 'live'].includes(s);

/** Words and rules for each button, beyond what shared.ts says is allowed. */
export const ACTION_META: Record<
	AdminKind,
	{ needsText?: boolean; confirm?: string; tone: 'primary' | 'secondary' | 'ghost' }
> = {
	comment: { needsText: true, tone: 'secondary' },
	answer: { needsText: true, tone: 'primary' },
	more: { needsText: true, tone: 'secondary' },
	approve: { confirm: 'Send this to production now?', tone: 'primary' },
	drop: { confirm: 'Drop this request?', tone: 'ghost' },
	revert: { confirm: 'Revert this change on the live site?', tone: 'secondary' },
	reopen: { tone: 'secondary' }
};

export const KIND_LABEL: Record<string, string> = {
	filed: 'Filed',
	comment: 'Note',
	answer: 'Answer',
	more: 'More changes asked for',
	approve: 'Sent to production',
	drop: 'Dropped',
	revert: 'Revert asked for',
	reopen: 'Reopened',
	status: 'Update',
	question: 'Question',
	reply: 'Reply',
	preview: 'Preview ready',
	live: 'Live',
	declined: 'Not doing this'
};

export const sizeText = (n: number) =>
	n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

export const isImage = (f: { type: string }) => f.type.startsWith('image/');

/** Adds files within the limits; returns what was kept and why anything was refused. */
/** `total`: a cap on all the files together, with the words to show when one
 *  would go over it (the preview bar's, MAX_REMOTE_TOTAL). */
export function addFiles(
	have: File[],
	more: File[],
	total?: { max: number; note: string }
): { files: File[]; errors: string[] } {
	const files = [...have];
	const errors = new Set<string>();
	const ok = ATTACH_ACCEPT.split(',');
	let sum = files.reduce((n, f) => n + f.size, 0);
	for (const f of more) {
		if (files.length >= MAX_FILES) errors.add(`At most ${MAX_FILES} files.`);
		else if (f.size > MAX_FILE) errors.add(`${f.name || 'A file'} is over ${MAX_FILE / 1048576} MB.`);
		else if (!ok.includes(f.type)) errors.add(`${f.name || 'A file'} is not a picture or PDF.`);
		else if (total && sum + f.size > total.max) errors.add(total.note);
		else {
			files.push(f);
			sum += f.size;
		}
	}
	return { files, errors: [...errors] };
}

const pad = (n: number) => String(n).padStart(2, '0');
export const when = (iso: string | null) => {
	if (!iso) return '';
	const d = new Date(iso);
	return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
