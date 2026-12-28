/**
 * Security rules whose code is not written yet. No rule's code is merged
 * without its test: each PR turns its lines here into real tests.
 * The `#57` groups keep that PR's case names, so the two can be compared.
 * Changed on purpose: #57 left the localhost dev origin unscoped; here only the
 * site's own origin is (scope.test.ts).
 */
import { describe, it } from 'vitest';


// PR 5 (king routes and CLI): now real tests in king.test.ts and king-cli.test.ts.

describe('PR 6: Directus adapter', () => {
	it.todo('missing is a loud 500 before any upload, not an upload to the root');
});
