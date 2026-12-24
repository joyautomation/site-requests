// State of the request dialog, shared by the header button and the dialog.
export const DRAFT_KEY = 'site-request-draft';

export const composer = $state({
	text: '',
	title: '',
	editTitle: false,
	ui: false,
	where: '',
	useWhere: true,
	files: [] as File[],
	sending: false,
	msg: null as null | { ok: boolean; text: string },
	filed: '',
	/** Set by the dialog; the button calls it. */
	open: null as null | (() => void),
	/** Waiting-on-you count for the badge. */
	waiting: 0,
	/** The session call said 401: sign in again before filing. */
	signedOut: false
});
