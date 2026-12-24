/** Never run: `pnpm check` compiles it, so the hook and handlers keep fitting SvelteKit's types. */
import type { Handle, RequestHandler } from '@sveltejs/kit';
import { sequence } from '@sveltejs/kit/hooks';
import { createRequestApi, type ApiConfig } from '../src/lib/handlers.js';
import { createHook } from '../src/lib/hook.js';

declare const config: ApiConfig<Parameters<RequestHandler>[0]>;
const api = createRequestApi(config);

export const GET: RequestHandler = api.session;
export const list: RequestHandler = api.list;
export const file: RequestHandler = api.file;
export const get: RequestHandler = api.get;
export const event: RequestHandler = api.event;
export const fileProxy: RequestHandler = api.fileProxy;

export const handle: Handle = createHook({ mainOrigin: 'https://example.com', isPreview: false });
export const sequenced: Handle = sequence(createHook({ mainOrigin: 'https://example.com', isPreview: false }));
