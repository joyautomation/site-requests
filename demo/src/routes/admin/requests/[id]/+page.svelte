<script lang="ts">
	import { page } from '$app/state';
	import { RequestDetail } from '$sr/svelte/index.js';
</script>

<RequestDetail id={page.params.id ?? ''} commit={page.url.searchParams.get('commit') ?? undefined} />
