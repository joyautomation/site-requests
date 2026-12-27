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

<style>
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: calc(var(--spacing-unit, 0.25rem) * 1.5);
		font-family: var(--sr-font, inherit);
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
		font-size: var(--text-sm, 0.875rem);
		padding: calc(var(--spacing-unit, 0.25rem) * 1.5) calc(var(--spacing-unit, 0.25rem) * 3);
	}
	.btn--md {
		font-size: var(--text-md, 1rem);
		padding: calc(var(--spacing-unit, 0.25rem) * 2.5) calc(var(--spacing-unit, 0.25rem) * 4);
	}
	.btn--lg {
		font-size: var(--text-lg, 1.125rem);
		padding: calc(var(--spacing-unit, 0.25rem) * 3) calc(var(--spacing-unit, 0.25rem) * 6);
	}

	.btn--primary {
		background: var(--theme-primary, #2563eb);
		color: var(--white, #fff);

		&:hover:not(:disabled) {
			background: var(--theme-primary-hover, #1d4ed8);
		}
	}

	.btn--secondary {
		background: transparent;
		color: var(--theme-primary, #2563eb);
		border-color: var(--theme-primary, #2563eb);

		&:hover:not(:disabled) {
			background: var(--theme-primary, #2563eb);
			color: var(--white, #fff);
		}
	}

	.btn--ghost {
		background: transparent;
		color: var(--theme-text, currentColor);

		&:hover:not(:disabled) {
			background: var(--theme-neutral-200, color-mix(in srgb, CanvasText 12%, Canvas));
		}
	}
</style>
