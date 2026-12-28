<script lang="ts">
	import Button from './Button.svelte';
	import { composer as c } from './composer.svelte.js';

	let {
		signInHref = '/admin/login?next=/admin/requests',
		listHref = '/admin/requests'
	}: {
		signInHref?: string;
		/** The request list; a storefront links to the main site's. */
		listHref?: string;
	} = $props();
</script>

<div class="bar" role="region" aria-label="Site requests">
	{#if c.signedOut}
		<Button href={signInHref}>Sign in to request</Button>
	{:else}
		<Button onclick={() => c.open?.()}>Request</Button>
	{/if}
	<a class="list" href={listHref}
		>Requests{#if c.waiting > 0}<span class="badge" title="{c.waiting} waiting on you"
				>{c.waiting}</span
			>{/if}</a
	>
</div>

<style>
	.bar {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: calc(var(--spacing-unit, 0.25rem) * 1.5);
		padding: calc(var(--spacing-unit, 0.25rem) * 0.5) var(--spacing-unit, 0.25rem);
		background: var(--theme-neutral-100, color-mix(in srgb, CanvasText 6%, Canvas));
		border-bottom: 1px solid var(--theme-neutral-300, color-mix(in srgb, CanvasText 22%, Canvas));
		font-size: 0.9rem;
	}
	.list {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 44px;
		color: inherit;
	}
	.badge {
		min-width: 1.4rem;
		padding: 0 0.4rem;
		text-align: center;
		border-radius: 999px;
		border: 2px solid var(--theme-primary-500, #2563eb);
		color: inherit;
		font-weight: 600;
		font-size: 0.875rem;
	}
</style>
