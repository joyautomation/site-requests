<script lang="ts">
	import { STATUS_LABEL, type Status, type WaitingOn } from '$lib/site-requests/shared';
	const { status, waiting = 'none' }: { status: Status; waiting?: WaitingOn } = $props();
</script>

<span class="badge s-{status}">{STATUS_LABEL[status] ?? status}</span>
{#if waiting === 'admin'}<span class="badge you">Waiting on you</span>{/if}

<style lang="scss">
	.badge {
		display: inline-block;
		padding: 0.1rem 0.6rem;
		border-radius: 999px;
		font-size: 0.875rem;
		border: 1px solid var(--theme-neutral-300);
		background: var(--theme-neutral-100);
	}
	.you {
		border: 2px solid var(--theme-primary-500);
		background: transparent;
		color: inherit;
		font-weight: 600;
	}
	.s-live {
		border-color: var(--theme-success-500, var(--theme-primary-500));
	}
	.s-dropped,
	.s-reverted,
	.s-declined {
		color: var(--theme-neutral-600);
	}
</style>
