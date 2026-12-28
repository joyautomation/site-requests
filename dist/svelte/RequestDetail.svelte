<script lang="ts">
	import { untrack } from 'svelte';
	import Button from './Button.svelte';
	import StatusBadge from './StatusBadge.svelte';
	import { fileUrl, getRequest, postEvent } from './api.js';
	import { ACTION_META, KIND_LABEL, addFiles, isImage, when } from './ui.js';
	import {
		ACTION_LABEL,
		ATTACH_ACCEPT,
		MAX_TEXT,
		actionsFor,
		commitOf,
		latestKingPreview,
		type AdminKind,
		type RequestDetail as Detail,
		type TimelineEvent
	} from '../shared.js';

	let {
		id,
		commit,
		brandName = (b: string) => b
	}: {
		id: string;
		/** What admins call a storefront, from its brand id. */
		brandName?: (brand: string) => string;
		/** The commit the admin looked at on the preview site (the bar's `?commit=`). When it is
		 *  not the latest preview's commit, Send to production refuses. */
		commit?: string;
	} = $props();
	let req = $state<Detail | null>(null);
	let events = $state<TimelineEvent[]>([]);
	let error = $state('');
	let text = $state('');
	let files = $state<File[]>([]);
	let busy = $state(false);
	let confirming = $state<AdminKind | null>(null);
	let picker = $state<HTMLInputElement>();

	/** `keepError`: after a refused action, the refusal must stay on screen. */
	async function load(keepError = false) {
		const wanted = id;
		try {
			const r = await getRequest(wanted);
			// The id moved on while this was loading: a late answer must not show under it.
			if (wanted !== id) return;
			req = r.request;
			events = r.events;
			if (!keepError) error = '';
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}
	// Another request can be opened in this same component: drop the old one before loading,
	// so no button ever acts on a request other than the one shown.
	$effect(() => {
		id;
		untrack(() => {
			req = null;
			events = [];
			text = '';
			files = [];
			confirming = null;
			error = '';
			load();
		});
	});

	const status = $derived(req?.status);
	// The latest king preview this page would approve, with its commit and time.
	const latestEvent = $derived(events.find((e) => e.id === latestKingPreview(events)));
	const latestCommit = $derived(commitOf(latestEvent?.body));
	const stale = $derived(
		!!commit && !!latestCommit && !(latestCommit.startsWith(commit) || commit.startsWith(latestCommit))
	);
	/** The confirm line for Send to production names the preview it will send. */
	const confirmText = (kind: AdminKind) =>
		kind === 'approve' && latestEvent && latestCommit
			? `Send the preview of ${when(latestEvent.date_created)}, commit ${latestCommit.slice(0, 7)}, to production?`
			: ACTION_META[kind].confirm;
	const actions = $derived(status ? actionsFor(status) : []);
	const asking = $derived(status === 'question');
	// A note can go on any request that is not closed; the server answers 409 otherwise.
	const canNote = $derived(!!status && !['reverted', 'dropped', 'declined'].includes(status));

	async function act(kind: AdminKind) {
		const meta = ACTION_META[kind];
		if (meta.needsText && !text.trim()) return;
		if (meta.confirm && confirming !== kind) {
			confirming = kind;
			return;
		}
		if (kind === 'approve' && stale) {
			error = `You looked at commit ${commit!.slice(0, 7)} on the preview, but the latest preview is commit ${latestCommit!.slice(0, 7)}. Open the preview again and look at it first.`;
			confirming = null;
			return;
		}
		confirming = null;
		busy = true;
		error = '';
		try {
			// Send to production names the preview shown here; the server refuses if a newer one is up.
			await postEvent(id, kind, text, files, kind === 'approve' ? latestKingPreview(events) : null);
			text = '';
			files = [];
			await load();
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			await load(true);
		}
		busy = false;
	}
	function pick(list: File[]) {
		const r = addFiles(files, list);
		files = r.files;
		if (r.errors.length) error = r.errors.join(' ');
	}
</script>

<div class="page">
	<h1>{req?.title ?? 'Request'}</h1>
	<div class="wrap">
		<p><a class="back" href="/admin/requests">All requests</a></p>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
		{#if stale}
			<p class="err" role="alert">
				The preview you looked at was commit {commit!.slice(0, 7)}; the latest is {latestCommit!.slice(0, 7)}. Look at the latest
				one before sending it.
			</p>
		{/if}
		{#if req}
			<div class="head">
				<StatusBadge status={req.status} waiting={req.waiting_on} />
				{#if req.brand}<span class="muted">{brandName(req.brand)}</span>{/if}
				{#if req.pr_number}<span class="muted">PR #{req.pr_number}{req.brand ? ` in ${brandName(req.brand)}` : ''}</span>{/if}
				{#if req.where}<span class="muted">Where: {req.where}</span>{/if}
			</div>
			{#if req.preview_url}
				<p>
					<a class="preview" href={req.preview_url} target="_blank" rel="noopener noreferrer"
						>Open the preview</a
					>
				</p>
			{/if}

			<ol class="timeline">
				{#each events as e (e.id)}
					<li class:king={e.king}>
						<div class="who">
							<b>{KIND_LABEL[e.kind] ?? e.kind}</b>
							<span class="muted">{e.king ? 'Team' : (e.author ?? '')} · {when(e.date_created)}</span>
						</div>
						{#if e.body}<p class="body">{e.body}</p>{/if}
						{#if e.files.length}
							<div class="files">
								{#each e.files as f (f.id)}
									{#if f.type.startsWith('image/')}
										<a href={fileUrl(f.id)} target="_blank" rel="noopener noreferrer"
											><img src={fileUrl(f.id)} alt={f.name} loading="lazy" /></a
										>
									{:else}
										<a class="file" href={fileUrl(f.id)} target="_blank" rel="noopener noreferrer">{f.name}</a>
									{/if}
								{/each}
							</div>
						{/if}
					</li>
				{/each}
			</ol>

			{#if canNote || actions.length}
				<form
					class="reply"
					onsubmit={(e) => {
						e.preventDefault();
						act(asking ? 'answer' : 'comment');
					}}
				>
					{#if canNote}
						<label for="reply">{asking ? 'Answer' : 'Reply'}</label>
						<textarea
							id="reply"
							rows="4"
							maxlength={MAX_TEXT}
							bind:value={text}
							onpaste={(e) => {
								const fs = [...(e.clipboardData?.files ?? [])];
								if (fs.length) (e.preventDefault(), pick(fs));
							}}
						></textarea>
						{#if files.length}
							<ul class="chips">
								{#each files as f, i (f)}
									<li class="chip">
										<span>{f.name || 'pasted image'}</span>
										<button type="button" aria-label="Remove {f.name}" onclick={() => (files = files.filter((_, k) => k !== i))}>×</button>
									</li>
								{/each}
							</ul>
						{/if}
					{/if}
					<div class="buttons">
						{#if canNote && !asking}
							<Button type="submit" variant="secondary" disabled={busy || !text.trim()}>Reply</Button>
						{/if}
						{#each actions as kind (kind)}
							{@const m = ACTION_META[kind]}
							{#if confirming === kind}
								<span class="sure">{confirmText(kind)}</span>
								<Button variant={m.tone} disabled={busy} onclick={() => act(kind)}>Yes, {ACTION_LABEL[kind].toLowerCase()}</Button>
								<Button variant="ghost" onclick={() => (confirming = null)}>Cancel</Button>
							{:else if !confirming}
								<Button
									variant={m.tone}
									disabled={busy || (!!m.needsText && !text.trim())}
									onclick={() => act(kind)}>{ACTION_LABEL[kind]}</Button
								>
							{/if}
						{/each}
						{#if canNote}
							<Button variant="ghost" disabled={busy} onclick={() => picker?.click()}>Attach</Button>
							<input bind:this={picker} type="file" multiple hidden accept={ATTACH_ACCEPT}
								onchange={(e) => { pick([...(e.currentTarget.files ?? [])]); e.currentTarget.value = ''; }} />
						{/if}
					</div>
				</form>
			{/if}
		{:else if !error}
			<p class="muted">Loading…</p>
		{/if}
	</div>
</div>

<style>
	.page {
		padding: 0 var(--sr-page-pad, 1rem) 2rem;
	}
	h1 {
		overflow-wrap: anywhere;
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
		max-width: 48rem;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 0.75rem;
		align-items: center;
	}
	.muted {
		color: var(--theme-neutral-600, color-mix(in srgb, CanvasText 65%, Canvas));
		font-size: 0.875rem;
	}
	.err {
		color: var(--theme-error-500, #c0392b);
	}
	.preview {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
	}
	.timeline {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-unit, 0.25rem);
		li {
			padding: calc(var(--spacing-unit, 0.25rem) * 1.5);
			border: 1px solid var(--theme-neutral-300, color-mix(in srgb, CanvasText 22%, Canvas));
			border-radius: var(--rounded-md, 0.5rem);
			&.king {
				background: var(--theme-neutral-50, color-mix(in srgb, CanvasText 3%, Canvas));
			}
		}
	}
	.who {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.75rem;
		align-items: baseline;
	}
	.body {
		margin: 0.5rem 0 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.files {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.5rem;
		/* A tiny image must still be a target one can tap. */
		a {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			min-width: 44px;
			min-height: 44px;
		}
		img {
			max-width: 100%;
			max-height: 20rem;
			border-radius: var(--rounded-sm, 6px);
			border: 1px solid var(--theme-neutral-300, color-mix(in srgb, CanvasText 22%, Canvas));
		}
	}
	.file {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}
	.reply {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-unit, 0.25rem);
		textarea {
			min-height: 7rem;
			font: inherit;
			width: 100%;
			box-sizing: border-box;
			padding: calc(var(--spacing-unit, 0.25rem) * 0.75);
			border-radius: var(--rounded-sm, 6px);
			border: 1px solid color-mix(in srgb, var(--theme-neutral-500, color-mix(in srgb, CanvasText 50%, Canvas)) 50%, transparent);
			background: color-mix(in srgb, var(--theme-neutral-100, color-mix(in srgb, CanvasText 6%, Canvas)) 80%, transparent);
			color: inherit;
		}
	}
	.chips {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding-left: 0.5rem;
		border: 1px solid var(--theme-neutral-300, color-mix(in srgb, CanvasText 22%, Canvas));
		border-radius: 999px;
		button {
			min-width: 44px;
			min-height: 44px;
			border: 0;
			background: none;
			color: inherit;
			cursor: pointer;
			font-size: 1.25rem;
		}
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-unit, 0.25rem);
		align-items: center;
	}
	.sure {
		font-weight: 600;
	}
	@media (pointer: coarse) {
		.reply textarea {
			font-size: 16px;
		}
	}
</style>
