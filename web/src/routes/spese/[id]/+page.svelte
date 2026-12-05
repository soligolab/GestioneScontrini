<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import SpesaForm from '#lib/components/SpesaForm.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{m.edit_expense()} · {m.app_title()}</title></svelte:head>

<h1 class="mb-6 text-2xl font-semibold tracking-tight">{m.edit_expense()}</h1>
<div class="max-w-2xl">
	{#key data.spesa.id}
		<SpesaForm
			spesa={data.spesa}
			persone={data.persone}
			categorie={data.categorie}
			esercenti={data.esercenti}
		/>
	{/key}
</div>
