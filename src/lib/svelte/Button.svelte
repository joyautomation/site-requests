<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		variant?: 'primary' | 'secondary' | 'ghost';
		size?: 'sm' | 'md' | 'lg';
		/** Render as a link when set. */
		href?: string;
		type?: 'button' | 'submit' | 'reset';
		disabled?: boolean;
		/** Stretch to fill the container width. */
		full?: boolean;
		onclick?: (e: MouseEvent) => void;
		children: Snippet;
	}

	const {
		variant = 'primary',
		size = 'md',
		href,
		type = 'button',
		disabled = false,
		full = false,
		onclick,
		children
	}: Props = $props();
</script>

{#if href}
	<a class="btn btn--{variant} btn--{size}" class:full {href} {onclick}>
		{@render children()}
	</a>
{:else}
	<button class="btn btn--{variant} btn--{size}" class:full {type} {disabled} {onclick}>
		{@render children()}
	</button>
{/if}

<style lang="scss">
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: calc(var(--spacing-unit) * 1.5);
		font-family: 'Space Grotesk', sans-serif;
		font-weight: var(--font-medium, 500);
		text-decoration: none;
		white-space: nowrap;
		border: 1px solid transparent;
		border-radius: var(--rounded-sm, 6px);
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			border-color 0.15s ease,
			color 0.15s ease,
			transform 0.05s ease;

		&:active {
			transform: translateY(1px);
		}

		&:disabled {
			opacity: 0.5;
			cursor: not-allowed;
		}
	}

	.full {
		width: 100%;
	}

	.btn--sm {
		font-size: var(--text-sm);
		padding: calc(var(--spacing-unit) * 1.5) calc(var(--spacing-unit) * 3);
	}
	.btn--md {
		font-size: var(--text-md);
		padding: calc(var(--spacing-unit) * 2.5) calc(var(--spacing-unit) * 4);
	}
	.btn--lg {
		font-size: var(--text-lg);
		padding: calc(var(--spacing-unit) * 3) calc(var(--spacing-unit) * 6);
	}

	.btn--primary {
		background: var(--theme-primary);
		color: var(--white);

		&:hover:not(:disabled) {
			background: var(--theme-primary-hover);
		}
	}

	.btn--secondary {
		background: transparent;
		color: var(--theme-primary);
		border-color: var(--theme-primary);

		&:hover:not(:disabled) {
			background: var(--theme-primary);
			color: var(--white);
		}
	}

	.btn--ghost {
		background: transparent;
		color: var(--theme-text);

		&:hover:not(:disabled) {
			background: var(--theme-neutral-200);
		}
	}
</style>
