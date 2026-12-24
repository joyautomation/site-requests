<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import { composer as c } from './composer.svelte';
</script>

<div class="bar" role="region" aria-label="Site requests">
	{#if c.signedOut}
		<Button href="/admin/login?next=/admin/requests">Sign in to request</Button>
	{:else}
		<Button onclick={() => c.open?.()}>Request</Button>
	{/if}
	<a class="list" href="/admin/requests"
		>Requests{#if c.waiting > 0}<span class="badge" title="{c.waiting} waiting on you"
				>{c.waiting}</span
			>{/if}</a
	>
</div>

<style lang="scss">
	.bar {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: calc(var(--spacing-unit) * 1.5);
		padding: calc(var(--spacing-unit) * 0.5) var(--spacing-unit);
		background: var(--theme-neutral-100);
		border-bottom: 1px solid var(--theme-neutral-300);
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
		border: 2px solid var(--theme-primary-500);
		color: inherit;
		font-weight: 600;
		font-size: 0.875rem;
	}
</style>
