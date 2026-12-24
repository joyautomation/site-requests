<script lang="ts">
	import { onMount } from 'svelte';
	import Content from '$lib/components/Content.svelte';
	import StatusBadge from '$lib/requests/StatusBadge.svelte';
	import { listRequests } from '$lib/requests/api';
	import { isOpen, when } from '$lib/requests/ui';
	import type { RequestSummary } from '$lib/site-requests/shared';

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

<svelte:head><title>Requests | Joy Automation</title></svelte:head>

<Content title="Requests" description="Changes you asked the team for.">
	<div class="wrap">
		<p><a class="back" href="/admin">Back to admin</a></p>
		{#if error}
			<p class="err" role="alert">Could not load requests: {error}</p>
		{:else if !requests}
			<p class="muted">Loading…</p>
		{:else if !requests.length}
			<p class="muted">Nothing yet. Use the Request button at the top of any page.</p>
		{/if}

		{#each [{ name: 'Open', list: open }, { name: 'Closed', list: closed }] as g}
			{#if g.list.length}
				<h3>{g.name}</h3>
				<ul class="list">
					{#each g.list as r (r.id)}
						<li>
							<a href="/admin/requests/{r.id}" class="item" class:mine={r.waiting_on === 'admin'}>
								<span class="t">{r.title}</span>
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
</Content>

<style lang="scss">
	.back {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}
	.wrap {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-unit);
	}
	h3 {
		margin: calc(var(--spacing-unit) * 2) 0 0;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-unit);
	}
	.item {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		min-height: 44px;
		padding: calc(var(--spacing-unit) * 1.5);
		border: 1px solid var(--theme-neutral-300);
		border-radius: var(--rounded-md, 0.5rem);
		color: inherit;
		text-decoration: none;
		&.mine {
			border-left: 4px solid var(--theme-primary-500);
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
		color: var(--theme-neutral-600);
		font-size: 0.875rem;
	}
	.err {
		color: var(--theme-error-500, #c0392b);
	}
</style>
