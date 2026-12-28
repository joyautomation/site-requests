<script lang="ts">
	// The Request dialog: a text box, screenshots (paste, drop, Attach) as chips, the page you are
	// on, a UI tick, a title preview and a draft kept across reloads. One multipart POST files it.
	import { onMount } from 'svelte';
	import Button from './Button.svelte';
	import {
		ATTACH_ACCEPT,
		MAX_FILES,
		MAX_REMOTE_TOTAL,
		MAX_TEXT,
		MAX_TITLE,
		deriveTitle,
		remoteTotalNote
	} from '../shared.js';
	import { ApiError, fileRequest, getSession, postEvent, postEventJson } from './api.js';
	import { composer as c, DRAFT_KEY } from './composer.svelte.js';
	import { addFiles, isImage, sizeText } from './ui.js';

	// With `followUp` the same dialog adds "more changes" to that request (JSON when `remote`,
	// since a preview posts cross-origin) and keeps its own state apart from the new-request draft.
	let {
		followUp = null,
		remote = false,
		onsent,
		siteName = 'the site',
		isDark = () => matchMedia('(prefers-color-scheme: dark)').matches,
		requestHref = (id: string) => `/admin/requests/${encodeURIComponent(id)}`,
		totalLimit
	}: {
		followUp?: { id: string; title: string } | null;
		remote?: boolean;
		onsent?: () => void;
		/** What admins call the site, for the attachment limit's note. */
		siteName?: string;
		/** Whether the page is showing dark; a site with a theme switch passes its own. */
		isDark?: () => boolean;
		/** Where "Filed. View it" goes; a storefront links to the request on the main site. */
		requestHref?: (id: string) => string;
		/** A cap on all attachments together, with the sentence shown when it is passed (a
		 *  storefront's proxy carries less than the site itself). */
		totalLimit?: { max: number; note: string };
	} = $props();
	const note = $derived(remoteTotalNote(siteName));
	const local = $state({
		text: '',
		files: [] as File[],
		sending: false,
		msg: null as null | { ok: boolean; text: string }
	});
	const s = $derived(followUp ? local : c);
	let dlg: HTMLDialogElement;
	let input = $state<HTMLInputElement>();
	let drag = $state(false);

	const auto = $derived(deriveTitle(s.text, s.files.map((f) => f.name)));
	const title = $derived((c.editTitle && c.title.trim()) || auto);
	const can = $derived(!s.sending && (!!s.text.trim() || s.files.length > 0) && (!!followUp || !!title));

	const urls = new Map<File, string>();
	const urlOf = (f: File) => {
		let u = urls.get(f);
		if (!u) urls.set(f, (u = URL.createObjectURL(f)));
		return u;
	};
	$effect(() => () => {
		for (const u of urls.values()) URL.revokeObjectURL(u);
		urls.clear();
	});

	function where() {
		const dark = isDark();
		return `${location.pathname}${location.search} · ${innerWidth}×${innerHeight} · ${dark ? 'dark' : 'light'}`;
	}

	export function open() {
		show();
	}
	function show() {
		s.msg = null;
		c.where = where();
		c.useWhere = true;
		if (!dlg.open) dlg.showModal();
	}

	onMount(() => {
		if (followUp) return;
		c.open = show;
		try {
			const j = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
			if (j && !s.text) s.text = String(j.text ?? '').slice(0, MAX_TEXT);
		} catch {
			/* no draft */
		}
		getSession()
			.then((s) => (c.waiting = s.waiting))
			.catch((e) => {
				if (e instanceof ApiError && e.status === 401) c.signedOut = true;
			});
		return () => (c.open = null);
	});
	$effect(() => {
		if (followUp) return;
		const t = c.text;
		try {
			if (t) localStorage.setItem(DRAFT_KEY, JSON.stringify({ text: t }));
			else localStorage.removeItem(DRAFT_KEY);
		} catch {
			/* storage off */
		}
	});

	function add(files: File[]) {
		// From a preview the files go as base64 JSON, so they share a smaller cap.
		const r = addFiles(s.files, files, totalLimit ?? (remote ? { max: MAX_REMOTE_TOTAL, note } : undefined));
		s.files = r.files;
		s.msg = r.errors.length ? { ok: false, text: r.errors.join(' ') } : null;
	}
	function remove(i: number) {
		const f = s.files[i];
		const u = f && urls.get(f);
		if (u) (URL.revokeObjectURL(u), urls.delete(f));
		s.files = s.files.filter((_, k) => k !== i);
	}
	function onpaste(e: ClipboardEvent) {
		const fs = [...(e.clipboardData?.files ?? [])];
		if (!fs.length) return;
		e.preventDefault();
		add(fs);
	}
	function ondrop(e: DragEvent) {
		drag = false;
		const fs = [...(e.dataTransfer?.files ?? [])];
		if (!fs.length) return;
		e.preventDefault();
		add(fs);
	}

	async function send() {
		if (!can) return;
		s.sending = true;
		s.msg = null;
		if (followUp) {
			try {
				await (remote ? postEventJson : postEvent)(followUp.id, 'more', s.text, s.files);
				for (let i = s.files.length - 1; i >= 0; i--) remove(i);
				local.text = '';
				dlg.close();
				onsent?.();
			} catch (e) {
				s.msg = { ok: false, text: `Not sent: ${e instanceof Error ? e.message : String(e)}` };
			}
			s.sending = false;
			return;
		}
		const f = new FormData();
		f.set('text', s.text);
		f.set('title', c.editTitle ? c.title.trim() : '');
		if (c.useWhere && c.where) f.set('where', c.where);
		if (c.ui) f.set('ui', '1');
		for (const x of s.files) f.append('file', x, x.name || 'pasted');
		try {
			const r = await fileRequest(f);
			for (let i = s.files.length - 1; i >= 0; i--) remove(i);
			Object.assign(c, { text: '', title: '', editTitle: false, ui: false, msg: null, filed: r.id });
			dlg.close();
			const id = r.id;
			setTimeout(() => {
				if (c.filed === id) c.filed = '';
			}, 6000);
		} catch (e) {
			if (e instanceof ApiError && e.status === 401) c.signedOut = true;
			s.msg = { ok: false, text: `Not filed: ${e instanceof Error ? e.message : String(e)}` };
		}
		s.sending = false;
	}
</script>

{#if !followUp && c.filed}
	<a class="filed" href={requestHref(c.filed)}>Filed. View it</a>
{/if}

<dialog bind:this={dlg} class="rdlg" aria-labelledby="req-title" closedby="any">
	<form
		class:drag
		ondragover={(e) => {
			if (e.dataTransfer?.types?.includes('Files')) {
				e.preventDefault();
				drag = true;
			}
		}}
		ondragleave={() => (drag = false)}
		{ondrop}
		onsubmit={(e) => {
			e.preventDefault();
			send();
		}}
	>
		<h2 id="req-title">{followUp ? 'More changes' : 'New request'}</h2>
		{#if followUp}<p class="muted">{followUp.title}</p>{/if}
		{#if remote}<p class="muted">{note}</p>{/if}
		<textarea
			rows="6"
			bind:value={s.text}
			maxlength={MAX_TEXT}
			{onpaste}
			placeholder={followUp ? 'What else should change? Paste or attach screenshots.' : 'What should change? Paste or attach screenshots.'}
			aria-label="Request"
		></textarea>

		{#if s.files.length}
			<ul class="chips">
				{#each s.files as f, i (f)}
					<li class="chip">
						{#if isImage(f)}<img src={urlOf(f)} alt="" />{/if}
						<span class="cn">{f.name || 'pasted image'}</span>
						<span class="muted">{sizeText(f.size)}</span>
						<button
							type="button"
							class="x"
							aria-label="Remove {f.name || 'attachment'}"
							disabled={s.sending}
							onclick={() => remove(i)}>×</button
						>
					</li>
				{/each}
			</ul>
		{/if}

		{#if !followUp}
		<div class="meta">
			{#if c.where && c.useWhere}
				<span class="chip"
					><span class="cn" title={c.where}>Where: {c.where}</span><button
						type="button"
						class="x"
						aria-label="Remove the where line"
						onclick={() => (c.useWhere = false)}>×</button
					></span
				>
			{:else if c.where}
				<button type="button" class="link" onclick={() => (c.useWhere = true)}>Add where</button>
			{/if}
			<label class="ck"
				><input type="checkbox" bind:checked={c.ui} /> This changes how the site looks</label
			>
		</div>

		<div class="ttl">
			{#if c.editTitle}
				<label class="field"
					>Title
					<input maxlength={MAX_TITLE} bind:value={c.title} placeholder={auto} autocomplete="off" /></label
				>
			{:else}
				<span class="muted">Title:</span>
				<b class="tv">{title || 'taken from your text'}</b>
				<button
					type="button"
					class="link"
					onclick={() => {
						c.editTitle = true;
						c.title = title;
					}}>edit title</button
				>
			{/if}
		</div>

		{/if}

		<div class="row">
			<Button type="submit" disabled={!can}
				>{followUp ? (s.sending ? 'Sending…' : 'Send changes') : s.sending ? 'Filing…' : 'File request'}</Button
			>
			<Button
				variant="secondary"
				disabled={s.sending || s.files.length >= MAX_FILES}
				onclick={() => input?.click()}>Attach</Button
			>
			<input
				bind:this={input}
				type="file"
				multiple
				accept={ATTACH_ACCEPT}
				hidden
				onchange={(e) => {
					add([...(e.currentTarget.files ?? [])]);
					e.currentTarget.value = '';
				}}
			/>
			<Button variant="ghost" onclick={() => dlg.close()}>Close</Button>
			<span class="muted count">{s.text.length}/{MAX_TEXT}</span>
		</div>
		{#if s.msg}<p class="alert" class:err={!s.msg.ok} role="alert">{s.msg.text}</p>{/if}
	</form>
</dialog>

<style>
	.rdlg {
		width: min(36rem, calc(100vw - 1.5rem));
		max-height: calc(100dvh - 1.5rem);
		overflow: auto;
		padding: calc(var(--spacing-unit, 0.25rem) * 2.5);
		border: 1px solid var(--theme-neutral-300, color-mix(in srgb, CanvasText 22%, Canvas));
		border-radius: var(--rounded-md, 0.5rem);
		background: var(--theme-background, Canvas);
		color: var(--theme-neutral-900, CanvasText);
		&::backdrop {
			background: rgb(0 0 0 / 0.5);
		}
	}
	h2 {
		margin: 0 0 var(--spacing-unit, 0.25rem);
	}
	form {
		display: flex;
		flex-direction: column;
		gap: calc(var(--spacing-unit, 0.25rem) * 1.5);
	}
	form.drag textarea {
		outline: 2px solid var(--theme-primary-500, #2563eb);
	}
	textarea {
		/* Holds against a site's own textarea height, which would otherwise win over `rows`. */
		min-height: 8em;
	}
	textarea,
	input:not([type='checkbox']) {
		font: inherit;
		width: 100%;
		box-sizing: border-box;
		padding: calc(var(--spacing-unit, 0.25rem) * 0.75);
		border-radius: var(--rounded-sm, 6px);
		border: 1px solid color-mix(in srgb, var(--theme-neutral-500, color-mix(in srgb, CanvasText 50%, Canvas)) 50%, transparent);
		background: color-mix(in srgb, var(--theme-neutral-100, color-mix(in srgb, CanvasText 6%, Canvas)) 80%, transparent);
		color: inherit;
	}
	input:not([type='checkbox']) {
		min-height: 44px;
	}
	.muted {
		color: var(--theme-neutral-600, color-mix(in srgb, CanvasText 65%, Canvas));
		font-size: 0.875rem;
	}
	.chips {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0 0 0 0.5rem;
		border: 1px solid var(--theme-neutral-300, color-mix(in srgb, CanvasText 22%, Canvas));
		border-radius: 999px;
		font-size: 0.875rem;
		max-width: 100%;
		img {
			height: 1.75rem;
			width: 1.75rem;
			object-fit: cover;
			border-radius: 0.25rem;
		}
	}
	.cn {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		max-width: 14rem;
	}
	.x {
		border: 0;
		background: none;
		color: inherit;
		cursor: pointer;
		font-size: 1.25rem;
		min-width: 44px;
		min-height: 44px;
	}
	.meta,
	.ttl,
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.75rem;
		min-width: 0;
	}
	.ck {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 44px;
		input {
			width: 1.25rem;
			height: 1.25rem;
		}
	}
	.tv {
		overflow-wrap: anywhere;
	}
	.field {
		display: block;
		width: 100%;
	}
	.link {
		background: none;
		border: 0;
		color: var(--theme-primary-500, #2563eb);
		text-decoration: underline;
		cursor: pointer;
		font: inherit;
		min-height: 44px;
		padding: 0 0.25rem;
	}
	.count {
		margin-left: auto;
	}
	.alert {
		margin: 0;
		&.err {
			color: var(--theme-error-500, #c0392b);
		}
	}
	.filed {
		position: fixed;
		z-index: 50;
		right: max(0.75rem, env(safe-area-inset-right));
		bottom: max(0.75rem, env(safe-area-inset-bottom));
		padding: 0.75rem 1rem;
		min-height: 44px;
		box-sizing: border-box;
		border-radius: var(--rounded-md, 0.5rem);
		background: var(--theme-neutral-100, color-mix(in srgb, CanvasText 6%, Canvas));
		border: 1px solid var(--theme-neutral-300, color-mix(in srgb, CanvasText 22%, Canvas));
		color: inherit;
	}
	@media (pointer: coarse) {
		textarea,
		input {
			font-size: 16px;
		}
	}
</style>
