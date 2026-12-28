<script lang="ts">
	import { onMount } from 'svelte';
	import StatusBadge from './StatusBadge.svelte';
	import { listRequests } from './api.js';
	import { isOpen, when } from './ui.js';
	import type { RequestSummary } from '../shared.js';

	let {
		backHref = '/admin',
		title = 'Requests',
		brandName = (b: string) => b
	}: {
		backHref?: string;
		title?: string;
		/** What admins call a storefront, from its brand id; a storefront's requests carry it. */
		brandName?: (brand: string) => string;
	} = $props();

	let requests = $state<RequestSummary[] | null>(null);
	let error = $state('');
	const open = $derived((requests ?? []).filter((r) => isOpen(r.status)));
	const closed = $derived((requests ?? []).filter((r) => !isOpen(r.status)));

	onMount(() => {
		listRequests()
			.then((r) => (requests = r))
			.catch((e) => (error = e.message));
	});
</script>

<div class="page">
	<h1>{title}</h1>
	<div class="wrap">
		<p><a class="back" href={backHref}>Back to admin</a></p>
		{#if error}
			<p class="err" role="alert">Could not load requests: {error}</p>
		{:else if !requests}
			<p class="muted">Loading…</p>
		{:else if !requests.length}
			<p class="muted">Nothing yet. Use the Request button at the top of any page.</p>
		{/if}

		{#each [{ name: 'Open', list: open }, { name: 'Closed', list: closed }] as g}
			{#if g.list.length}
				<h2>{g.name}</h2>
				<ul class="list">
					{#each g.list as r (r.id)}
						<li>
							<a href="/admin/requests/{r.id}" class="item" class:mine={r.waiting_on === 'admin'}>
								<span class="t">{#if r.brand}<span class="store">{brandName(r.brand)}</span>{/if}{r.title}</span>
								<span class="m">
									<StatusBadge status={r.status} waiting={r.waiting_on} />
									<span class="muted">{r.author ?? ''} · {when(r.date_updated ?? r.date_created)}</span>
								</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		{/each}
	</div>
</div>

<style>
	.store {
		font-weight: 600;
	}
	/* The space after the colon is a margin: the compiler drops a space before {/if}. */
	.store {
		margin-inline-end: 0.3em;
	}
	.store::after {
		content: ':';
	}
	.page {
		padding: 0 var(--sr-page-pad, 1rem) 2rem;
	}
	.back {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}
	.wrap {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-unit, 0.25rem);
	}
	h2 {
		font-size: var(--text-lg, 1.17rem);
		/* A site's h2 colour is picked for big headings, and can fail contrast at this size. */
		color: var(--theme-text, inherit);
		margin: calc(var(--spacing-unit, 0.25rem) * 2) 0 0;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-unit, 0.25rem);
	}
	.item {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		min-height: 44px;
		padding: calc(var(--spacing-unit, 0.25rem) * 1.5);
		border: 1px solid var(--theme-neutral-300, color-mix(in srgb, CanvasText 22%, Canvas));
		border-radius: var(--rounded-md, 0.5rem);
		color: inherit;
		text-decoration: none;
		&.mine {
			border-left: 4px solid var(--theme-primary-500, #2563eb);
		}
	}
	.t {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.m {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.75rem;
		align-items: center;
	}
	.muted {
		color: var(--theme-neutral-600, color-mix(in srgb, CanvasText 65%, Canvas));
		font-size: 0.875rem;
	}
	.err {
		color: var(--theme-error-500, #c0392b);
	}
</style>
