<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.nav_summaries()} · {m.app_title()}</title></svelte:head>

<h1 class="mb-6 text-2xl font-semibold tracking-tight">{m.nav_summaries()}</h1>
<p class="text-slate-500 dark:text-slate-400">{m.coming_soon()}</p>
