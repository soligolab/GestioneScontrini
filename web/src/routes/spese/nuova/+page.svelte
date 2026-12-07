<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import SpesaForm from '#lib/components/SpesaForm.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{m.nav_new_expense()} · {m.app_title()}</title></svelte:head>

<h1 class="mb-6 text-2xl font-semibold tracking-tight">{m.nav_new_expense()}</h1>
<div class="max-w-2xl">
	<SpesaForm
		persone={data.persone}
		categorie={data.categorie}
		esercenti={data.esercenti}
		fondi={data.fondi}
	/>
</div>
