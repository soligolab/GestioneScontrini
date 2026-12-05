<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
</script>

<div class="mx-auto mt-8 flex max-w-md flex-col items-center gap-3 card px-6 py-10 text-center">
	<TriangleAlert class="size-10 text-amber-500" />
	<h1 class="text-lg font-semibold">{m.error_loading()}</h1>
	<p class="text-sm text-slate-500 dark:text-slate-400">{page.status} · {page.error?.message}</p>
	<button type="button" class="mt-2 btn-secondary" onclick={() => location.reload()}>
		{m.retry()}
	</button>
</div>
