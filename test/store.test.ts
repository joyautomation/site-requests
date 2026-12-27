import { expect, it } from 'vitest';
import { runStoreContract } from '../src/lib/contract.js';
import { memoryStore } from '../src/lib/memory-store.js';

runStoreContract(() => memoryStore());

it('feeds events that share a timestamp once each, in write order', async () => {
	const s = memoryStore(() => '2026-01-01T00:00:00.000Z');
	const author = { id: 'a', email: null, name: null };
	const { id } = await s.createRequest({ title: 't', body: 'b', where: null, ui: false, brand: null }, { body: '0', author, files: [] });
	for (const body of ['1', '2']) await s.appendEvent(id, { kind: 'comment', body, author, files: [] });
	const bodies: (string | null)[] = [];
	let after: string | undefined;
	for (let i = 0; i < 4; i++) {
		const page = await s.listEvents({ after, limit: 1 });
		bodies.push(...page.events.map((e) => e.body));
		after = page.cursor;
	}
	expect(bodies).toEqual(['0', '1', '2']);
});
