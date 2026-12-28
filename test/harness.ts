/** A memory store that records its calls and can be told to fail, plus users. */
import { previewBody } from '../src/lib/agent.js';
import type { Deps } from '../src/lib/flows.js';
import { memoryStore } from '../src/lib/memory-store.js';
import type { Scope } from '../src/lib/scope.js';
import type { Status } from '../src/lib/shared.js';
import type { AuthedUser, RequestStore } from '../src/lib/store.js';

export const ADMIN: AuthedUser = { id: 'admin-id', email: 'james@x.com', name: 'James', role: 'admin' };
export const KING: AuthedUser = { id: 'king-id', email: 'king@x.com', name: 'King', role: 'king' };
export const MAIN: Scope = { kind: 'main' };
export const pr = (n: number, brand: string | null = null): Scope => ({ kind: 'preview', pr: n, brand });
export const SHA = 'a'.repeat(40);
export const PNG = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])], 'shot.png');

const WRITES = ['createRequest', 'casStatus', 'appendEvent', 'setPreview', 'putFile', 'deleteFiles'];

export async function harness(seed: { status?: Status; pr?: number | null; previews?: (string | null)[] } = {}) {
	let t = 0;
	const real = memoryStore(() => new Date(Date.UTC(2026, 0, 1, 0, 0, t++)).toISOString());
	const calls: string[] = [];
	const fail: { cas?: boolean; event?: boolean; create?: boolean; put?: number; rejected?: string; approvers?: { allow: string[]; deny: string[] }; beforeCas?: () => Promise<void> } = {};
	let puts = 0;
	const store = new Proxy(real, {
		get(target, name: keyof RequestStore & string) {
			return async (...args: unknown[]) => {
				calls.push(name);
				if (name === 'casStatus') {
					const run = fail.beforeCas;
					fail.beforeCas = undefined;
					await run?.();
				}
				if (name === 'casStatus' && fail.cas) return false;
				if (name === 'appendEvent' && fail.event) throw new Error('event write failed');
				if (name === 'createRequest' && fail.create) throw new Error('create failed');
				if (name === 'putFile' && ++puts === fail.put) throw new Error('upload failed');
				return (target[name] as (...a: unknown[]) => unknown).apply(target, args);
			};
		}
	});
	const deps: Deps = {
		store,
		auth: {
			reject: async () => fail.rejected ?? null,
			kingId: async () => KING.id,
			approvers: async () => fail.approvers ?? { allow: [ADMIN.email], deny: [] }
		},
		config: { mainOrigin: 'https://example.com', previewHost: 'preview.example.com', siteName: 'example.com' }
	};
	const { id } = await real.createRequest(
		{ title: 't', body: 'b', where: null, ui: false, brand: null },
		{ body: 'b', author: ADMIN, files: [] }
	);
	if (seed.pr !== null) await real.setPreview(id, { pr_number: seed.pr ?? 57, preview_url: 'https://pr-57.preview.example.com' });
	const previews: string[] = [];
	for (const body of seed.previews ?? [previewBody(SHA, ''), previewBody(SHA, '')])
		previews.push((await real.appendEvent(id, { kind: 'preview', body, author: KING, files: [] })).id);
	await real.casStatus(id, 'new', { status: seed.status ?? 'preview', waiting_on: 'admin' });
	return {
		deps,
		real,
		id,
		previews,
		latest: previews.at(-1)!,
		fail,
		calls,
		writes: () => calls.filter((c) => WRITES.includes(c)),
		status: async () => (await real.getRequest(id))!.request.status,
		events: async () => (await real.getRequest(id))!.events
	};
}

/** The HTTP status a flow ends with. */
export const code = (p: Promise<unknown>) => p.then(() => 200, (e) => e.status ?? e);
