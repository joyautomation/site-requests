import { env } from '$env/dynamic/private';
import { createHook } from '$sr/hook.js';
import { ORIGIN } from '$lib/requests.server';

export const handle = createHook({ mainOrigin: ORIGIN, isPreview: env.PREVIEW === '1' });
