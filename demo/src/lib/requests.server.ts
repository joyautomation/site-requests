import { env } from '$env/dynamic/private';
import { createRequestApi } from '$sr/handlers.js';
import { memoryStore } from '$sr/memory-store.js';

export const ORIGIN = 'http://localhost:5199';
const admin = { id: 'admin', email: 'admin@example.com', name: 'Admin', role: 'admin' as const };

export const api = createRequestApi({
	store: memoryStore(),
	auth: {
		admin: async () => admin,
		reject: async () => null,
		kingId: async () => 'king',
		approvers: async () => ({ allow: [admin.email], deny: [] })
	},
	config: { mainOrigin: ORIGIN, siteName: 'the demo' },
	isPreview: env.PREVIEW === '1'
});
