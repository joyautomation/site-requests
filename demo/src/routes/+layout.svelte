<script lang="ts">
	import { RequestButton, RequestDialog } from '$sr/svelte/index.js';
	let { children } = $props();
</script>

<RequestButton />
<RequestDialog siteName="the demo" />
{@render children()}
