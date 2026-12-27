<script lang="ts">
	// The bar on a PR's preview host: the request this PR belongs to, with More changes and Drop.
	// It calls the main site with the admin's cookies. The main site refuses to approve from a
	// preview (the PR's own code runs here), so Send to production is a link to the request's
	// page on the main site, where the approve happens.
	import { onMount } from 'svelte';
	import Button from './Button.svelte';
	import { ACTION_LABEL, actionsFor, type AdminKind, type RequestSummary } from '../shared.js';
	import { ApiError, getSession, postEventJson, requestForPr, setApiBase } from './api.js';
	import { ACTION_META } from './ui.js';
	import StatusBadge from './StatusBadge.svelte';
	import RequestDialog from './RequestDialog.svelte';
	import { STATUS_LABEL } from '../shared.js';

	const {
		pr,
		mainOrigin,
		siteName,
		signInPath = '/admin/login?next=/admin/requests',
		prUrl,
		isDark,
		commit
	}: {
		pr: number;
		/** The main site's origin; every call and link goes there, never to the preview. */
		mainOrigin: string;
		siteName: string;
		signInPath?: string;
		/** The pull request's page, linked when no request belongs to this PR. */
		prUrl?: string;
		isDark?: () => boolean;
		/** The commit this build shows (the site fills it from its build env). Sent on the Send to
		 *  production link, so the request page can refuse when a newer preview came in. */
		commit?: string;
	} = $props();

	let phase = $state<'loading' | 'signedout' | 'none' | 'ready' | 'hidden'>('loading');
	let req = $state<RequestSummary | null>(null);
	let open = $state(true);
	let busy = $state(false);
	let error = $state('');
	let confirming = $state<AdminKind | null>(null);
	let dialog: ReturnType<typeof RequestDialog> | undefined = $state();
	let barEl = $state<HTMLElement>();

	const actions = $derived(req ? actionsFor(req.status).filter((k) => k === 'drop') : []);
	const canShip = $derived(!!req && actionsFor(req.status).includes('approve'));
	const canMore = $derived(!!req && actionsFor(req.status).includes('more'));

	async function load() {
		try {
			req = await requestForPr(pr);
			phase = req ? 'ready' : 'none';
		} catch {
			phase = 'hidden';
		}
	}

	onMount(() => {
		setApiBase(mainOrigin);
		(async () => {
			try {
				await getSession();
			} catch (e) {
				phase = e instanceof ApiError && e.status === 401 ? 'signedout' : 'hidden';
				return;
			}
			await load();
		})();
	});

	// Keep page content clear of the bar.
	$effect(() => {
		const h = phase !== 'hidden' && barEl ? barEl.offsetHeight : 0;
		document.documentElement.style.setProperty('--preview-bar-h', `${h}px`);
		document.body.style.paddingBottom = h ? `${h}px` : '';
		return () => {
			document.body.style.paddingBottom = '';
		};
	});

	async function act(kind: AdminKind) {
		if (!req || busy) return;
		busy = true;
		error = '';
		try {
			await postEventJson(req.id, kind, '');
			confirming = null;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
		await load();
		busy = false;
	}
</script>

{#if phase !== 'hidden' && phase !== 'loading'}
	{#if !open}
		<button class="pill" type="button" onclick={() => (open = true)} aria-label="Open the review bar"
			>PR #{pr}{#if req}: {STATUS_LABEL[req.status]}{/if}</button
		>
	{:else}
		<div class="pbar" role="region" aria-label="Preview review bar" bind:this={barEl}>
			<div class="top">
				{#if phase === 'signedout'}
					<span>Preview of PR #{pr}. Sign in on {siteName} to review.</span>
					<Button href="{mainOrigin}{signInPath}">Sign in</Button>
				{:else if phase === 'none'}
					<span>Preview of PR #{pr}</span>
					{#if prUrl}<a class="lnk" href={prUrl}>Open the PR</a>{/if}
				{:else if req}
					<span class="ttl" title={req.title}>{req.title}</span>
					<StatusBadge status={req.status} waiting={req.waiting_on} />
				{/if}
				<button class="x" type="button" onclick={() => (open = false)} aria-label="Collapse the bar">×</button>
			</div>
			{#if phase === 'ready' && req}
				<div class="acts">
					{#if confirming}
						<span class="ask">{ACTION_META[confirming].confirm}</span>
						<Button disabled={busy} onclick={() => act(confirming!)}
							>{busy ? 'Working…' : `Yes, ${ACTION_LABEL[confirming].toLowerCase()}`}</Button
						>
						<Button variant="ghost" disabled={busy} onclick={() => (confirming = null)}>Cancel</Button>
					{:else}
						{#if canMore}<Button variant="secondary" onclick={() => dialog?.open()}>{ACTION_LABEL.more}</Button>{/if}
						{#if canShip}<Button href="{mainOrigin}/admin/requests/{encodeURIComponent(req.id)}{commit ? `?commit=${encodeURIComponent(commit)}` : ''}">{ACTION_LABEL.approve}</Button>{/if}
						{#each actions as k (k)}
							<Button variant={ACTION_META[k].tone} onclick={() => (confirming = k)}>{ACTION_LABEL[k]}</Button>
						{/each}
						<a class="lnk" href="{mainOrigin}/admin/requests/{req.id}">Open request</a>
					{/if}
				</div>
			{/if}
			{#if error}<p class="err" role="alert">{error}</p>{/if}
		</div>
	{/if}
	{#if req}
		<RequestDialog bind:this={dialog} remote {siteName} {isDark} followUp={{ id: req.id, title: req.title }} onsent={load} />
	{/if}
{/if}

<style>
	.pbar,
	.pill {
		position: fixed;
		z-index: 60;
		box-sizing: border-box;
		background: var(--theme-neutral-100, color-mix(in srgb, CanvasText 6%, Canvas));
		color: var(--theme-neutral-900, CanvasText);
		border: 1px solid var(--theme-neutral-300, color-mix(in srgb, CanvasText 22%, Canvas));
		font-size: 0.9rem;
	}
	.pbar {
		left: 0;
		right: 0;
		bottom: 0;
		padding: 0.25rem max(0.75rem, env(safe-area-inset-right)) max(0.25rem, env(safe-area-inset-bottom))
			max(0.75rem, env(safe-area-inset-left));
		border-width: 1px 0 0;
		display: flex;
		flex-direction: column;
	}
	.pill {
		right: max(0.75rem, env(safe-area-inset-right));
		bottom: max(0.75rem, env(safe-area-inset-bottom));
		min-height: 44px;
		padding: 0 1rem;
		border-radius: 999px;
		cursor: pointer;
		font: inherit;
		max-width: calc(100vw - 1.5rem);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.top,
	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.75rem;
		min-width: 0;
	}
	.top .ttl {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		max-width: min(32rem, 100%);
	}
	.x {
		margin-left: auto;
		border: 0;
		background: none;
		color: inherit;
		cursor: pointer;
		font-size: 1.5rem;
		min-width: 44px;
		min-height: 44px;
	}
	.lnk {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		color: var(--theme-primary-500, #2563eb);
		text-decoration: underline;
	}
	.ask {
		font-weight: 600;
	}
	.err {
		margin: 0 0 0.25rem;
		color: var(--theme-error-500, #c0392b);
	}
</style>
