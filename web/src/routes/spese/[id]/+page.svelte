<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { formatDay, ymdLocale } from '#lib/dates.js';
	import { nomeUtente } from '#lib/data.js';
	import SpesaForm from '#lib/components/SpesaForm.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const autore = $derived(nomeUtente(data.spesa.expand?.inserita_da));
</script>

<svelte:head><title>{m.edit_expense()} · {m.app_title()}</title></svelte:head>

<h1 class="text-2xl font-semibold tracking-tight">{m.edit_expense()}</h1>
{#if autore}
	<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
		{m.inserted_by({ name: autore, date: formatDay(ymdLocale(data.spesa.created), getLocale()) })}
	</p>
{/if}
<div class="mt-6 max-w-2xl">
	{#key data.spesa.id}
		<SpesaForm
			spesa={data.spesa}
			persone={data.persone}
			categorie={data.categorie}
			esercenti={data.esercenti}
			fondi={data.fondi}
		/>
	{/key}
</div>
