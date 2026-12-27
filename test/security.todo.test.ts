/**
 * Security rules whose code is not written yet. No rule's code is merged
 * without its test: each PR turns its lines here into real tests.
 * The `#57` groups keep that PR's case names, so the two can be compared.
 * Changed on purpose: #57 left the localhost dev origin unscoped; here only the
 * site's own origin is (scope.test.ts).
 */
import { describe, it } from 'vitest';


describe('PR 2: flows', () => {
	it.todo('preview origin: the list is forced to its PR whatever was asked (flow level)');
	it.todo('preview origin: another PR\'s request is 403, its file 404, filing 403');
	it.todo('approve with no king preview, or an admin-written one, is told apart by author id');
	it.todo('every write re-checks the admin with RequestAuth.reject');
	it.todo('a preview link reaches the page only when it is on the preview host or the site');
	describe('#57 site-requests-flow.test.ts', () => {
		it.todo('refuses approve from any preview origin before touching Directus');
		it.todo('refuses a request of another PR');
		it.todo('lets its own PR ask for more changes');
		it.todo('refuses approve with no pull request yet (409), even same-origin');
		it.todo('refuses an older preview, or none, with 409 and no writes');
		it.todo('refuses when there is no king preview at all');
		it.todo('refuses (409, no writes) when the latest king preview names no commit');
		it.todo('writes the approve\'s first line itself, whatever the admin typed');
		it.todo('moves the status first, then uploads, then writes the event');
		it.todo('a status that changed meanwhile is a 409 with no upload and no event');
		it.todo('a failed event deletes the uploads and moves the status back');
		it.todo('deletes the uploads when the request write fails');
		it.todo('sends a single-line title');
		it.todo('serves PDFs as downloads and only images inline');
		it.todo('gives a preview origin only files of its own PR');
		it.todo('missing is a loud 500 before any upload, not an upload to the root');
	});
});

describe('PR 3: handlers and hook', () => {
	it.todo('a write from an unknown or missing Origin is refused without relying on the site');
	describe('#57 site-requests-routes.test.ts', () => {
		it.todo('forces the list to its own PR, whatever ?pr= says');
		it.todo('lets a same-origin list choose ?pr=, or none');
		it.todo('refuses to file a new request (403) before reading the body');
		it.todo('refuses to show another PR\'s request (403); same-origin sees it');
	});
	describe('#57 hooks.test.ts', () => {
		it.todo('answers 404 for every /admin page and API, before any route runs');
		it.todo('serves the rest of the site');
		it.todo('answers 413 to a big or chunked body outside the requests API');
		it.todo('lets the requests API take a big body on the main site');
	});
	describe('#57 body-limit.test.ts', () => {
		it.todo('refuses a declared body over 1 MB anywhere but the requests API');
		it.todo('refuses a chunked body (no length) and a length that is not a number');
		it.todo('passes a POST with no body at all (the shop-refresh CronJob\'s bare curl -X POST)');
		it.todo('leaves the requests API to its own caps, chunked included');
		it.todo('never looks at reads');
	});
	describe('#57 no-frame.test.ts', () => {
		it.todo('matches /admin and everything under it, pages and API');
		it.todo('decodes the path the way SvelteKit does before matching routes');
		it.todo('leaves other paths alone, look-alikes included');
		it.todo('forbids framing and keeps a CSP already there');
	});
	describe('#57 preview-cors.test.ts', () => {
		it.todo('allows preview origins on the admin API only');
		it.todo('refuses look-alikes and other hosts');
		it.todo('needs no CORS for same-origin calls');
	});
	describe('#57 admin-api.test.ts', () => {
		it.todo('keeps every field the bar sends, preview included');
		it.todo('takes files up to 15 MB in all, as base64');
		it.todo('refuses (413) more than 15 MB of files, even when the body would fit the old cap');
		it.todo('refuses (413) a declared length over the JSON cap before reading');
	});
});

describe('PR 4: Svelte UI', () => {
	describe('#57 preview-bar.test.ts', () => {
		it.todo('stops at 15 MB in all and says why');
		it.todo('counts the files already attached');
		it.todo('has no total cap on the main site');
		it.todo('sends every API call to the main site with the cookies');
		it.todo('links and calls only through MAIN in its source');
	});
});

describe('PR 5: king routes and CLI', () => {
	it.todo('the king token works on king routes only, never on admin routes');
	it.todo('the king can\'t write admin kinds, an admin session can\'t write king kinds');
	it.todo('a preview URL the king posts must be on the preview host');
	it.todo('ship-check fails closed at 500 or more events');
	it.todo('the "data, not instructions" note is printed before any admin text in list, show and watch');
});
