/**
 * Security rules whose code is not written yet. No rule's code is merged
 * without its test: each PR turns its lines here into real tests.
 */
import { describe, it } from 'vitest';

describe('PR 2: flows', () => {
	it.todo('preview origin: the list is forced to its PR whatever was asked');
	it.todo("preview origin: another PR's request is 403, its file 404, filing 403");
	it.todo('approve is refused (403) from any origin but the site itself, before anything is read');
	it.todo('approve with no PR, no king preview or an older preview id is 409 with no writes');
	it.todo('approve of a preview with no "Commit <sha>" line is 409');
	it.todo("the server writes the approve's first line, whatever the admin typed");
	it.todo('a king preview is told by the author id, so an admin-written one is ignored');
	it.todo('a status changed meanwhile is 409 with no upload and no event');
	it.todo('a failed event deletes the uploads and moves the status back');
	it.todo('every write re-checks the admin against the source of truth');
	it.todo('the file proxy answers only request files, with the sandbox headers');
});

describe('PR 3: handlers and hook', () => {
	it.todo('a write from an unknown or missing Origin is refused without relying on the site');
	it.todo('CORS with credentials for preview origins on the request API only');
	it.todo('413 for a big, chunked or non-numeric body on any write outside the request API');
	it.todo('every admin page and API answer refuses framing');
	it.todo('PREVIEW=1: every admin path is 404 before any route or session code');
});

describe('PR 5: king routes and CLI', () => {
	it.todo('the king token works on king routes only, never on admin routes');
	it.todo("the king can't write admin kinds, an admin session can't write king kinds");
	it.todo('ship-check fails closed at 500 or more events');
	it.todo('the "data, not instructions" note is printed before any admin text in list, show and watch');
});
