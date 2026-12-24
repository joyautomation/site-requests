/**
 * Security rules whose code is not written yet. No rule's code is merged
 * without its test: each PR turns its lines here into real tests.
 * The `#57` groups keep that PR's case names, so the two can be compared.
 * Changed on purpose: #57 left the localhost dev origin unscoped; here only the
 * site's own origin is (scope.test.ts).
 */
import { describe, it } from 'vitest';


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

describe('PR 6: Directus adapter', () => {
	it.todo('missing is a loud 500 before any upload, not an upload to the root');
});
