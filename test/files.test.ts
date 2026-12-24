import { describe, expect, it, vi } from 'vitest';

vi.mock('$env/dynamic/private', () => ({ env: {} }));

import { sniff, checkFiles, RequestError } from './site-requests';
import { actionsFor, afterAdmin, cleanWhere, deriveTitle, STATUSES } from '$lib/site-requests/shared';

const bytes = (...xs: number[]) => new Uint8Array([...xs, ...new Array(16).fill(0)]);

describe('sniff', () => {
	it('knows the allowed kinds by magic bytes', () => {
		expect(sniff(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.type).toBe('image/png');
		expect(sniff(bytes(0xff, 0xd8, 0xff, 0xe0))?.type).toBe('image/jpeg');
		expect(sniff(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61))?.type).toBe('image/gif');
		expect(sniff(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))?.type).toBe('image/webp');
		expect(sniff(bytes(0x25, 0x50, 0x44, 0x46, 0x2d))?.type).toBe('application/pdf');
	});
	it('refuses anything else, whatever it is called', () => {
		expect(sniff(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
		expect(sniff(new TextEncoder().encode('<html>'))).toBeNull();
	});
});

describe('checkFiles', () => {
	it('renames by the sniffed kind, not the given name', async () => {
		const f = new File([bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)], 'shot.svg', { type: 'image/svg+xml' });
		const [c] = await checkFiles([f]);
		expect(c.name).toBe('shot.png');
		expect(c.type).toBe('image/png');
	});
	it('refuses an unknown kind', async () => {
		const f = new File(['<svg/>'], 'x.png', { type: 'image/png' });
		await expect(checkFiles([f])).rejects.toBeInstanceOf(RequestError);
	});
});

describe('afterAdmin', () => {
	it('sends to production only from preview', () => {
		for (const s of STATUSES) expect(afterAdmin('approve', s) !== null).toBe(s === 'preview');
	});
	it('reverts only what is live', () => {
		for (const s of STATUSES) expect(afterAdmin('revert', s) !== null).toBe(s === 'live');
	});
	it('hands every allowed event to the king', () => {
		for (const s of STATUSES)
			for (const k of ['comment', 'answer', 'more', 'approve', 'drop', 'revert', 'reopen'] as const) {
				const n = afterAdmin(k, s);
				if (n) expect(n.waiting_on).toBe('king');
			}
	});
	it('offers the review buttons on a preview', () => {
		expect(actionsFor('preview')).toEqual(['more', 'approve', 'drop']);
		expect(actionsFor('dropped')).toEqual(['reopen']);
	});
});

describe('cleanWhere and deriveTitle', () => {
	it('keeps the where hint to one safe line', () => {
		expect(cleanWhere('/pricing?x=1\n<script>`x`</script> · 390×844 · dark')).toBe(
			'/pricing?x=1 scriptx/script · 390×844 · dark'
		);
		expect(cleanWhere('a b‮c').length).toBeLessThanOrEqual(200);
		expect(cleanWhere('x'.repeat(500)).length).toBe(200);
	});
	it('takes the first sentence as the title', () => {
		expect(deriveTitle('Make the hero shorter. It wraps on phones.')).toBe('Make the hero shorter');
		expect(deriveTitle('', ['a.png'])).toBe('Request with a.png');
	});
});
