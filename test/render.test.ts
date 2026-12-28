/** Server-renders each component once: they compile and need nothing from a site. */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import * as ui from '../src/lib/svelte/index.js';
import { composer } from '../src/lib/svelte/composer.svelte.js';

describe('the components render on the server', () => {
	it('renders each with only its own props', () => {
		expect(render(ui.RequestButton).body).toContain('Requests');
		expect(render(ui.RequestDialog).body).toContain('File request');
		expect(render(ui.RequestList).body).toContain('Loading');
		expect(render(ui.RequestDetail, { props: { id: 'x' } }).body).toContain('All requests');
		expect(render(ui.StatusBadge, { props: { status: 'preview', waiting: 'admin' } }).body).toContain('Waiting on you');
		// The bar stays out of the page until it knows who is looking.
		expect(render(ui.PreviewBar, { props: { pr: 1, mainOrigin: 'https://example.com', siteName: 'x' } }).body).not.toContain('pbar');
	});
});

describe('on a storefront', () => {
	it('links the list and a filed request to the main site', () => {
		expect(render(ui.RequestButton).body).toContain('href="/admin/requests"');
		expect(render(ui.RequestButton, { props: { listHref: 'https://example.com/admin/requests' } }).body).toContain(
			'href="https://example.com/admin/requests"'
		);
		composer.filed = 'a b';
		try {
			expect(render(ui.RequestDialog).body).toContain('href="/admin/requests/a%20b"');
			const body = render(ui.RequestDialog, { props: { requestHref: (id: string) => `https://example.com/admin/requests/${id}` } }).body;
			expect(body).toContain('href="https://example.com/admin/requests/a b"');
		} finally {
			composer.filed = '';
		}
	});
});

describe('the public UI exports', () => {
	it('lets a storefront point the calls at its own proxy', () => {
		expect(typeof ui.setApiBase).toBe('function');
	});
});
