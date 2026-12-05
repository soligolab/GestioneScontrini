<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { formatCents } from '#lib/money.js';
	import { formatMonth } from '#lib/dates.js';
	import { corrisponde, raggruppaPerMese } from '#lib/aggregazioni.js';
	import { seguiModifiche } from '#lib/data.js';
	import SpesaRiga from '#lib/components/SpesaRiga.svelte';
	import Search from '@lucide/svelte/icons/search';
	import Plus from '@lucide/svelte/icons/plus';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// le spese inserite da un familiare, o da un altro dispositivo, compaiono senza ricaricare
	onMount(() =>
		seguiModifiche(
			['spese', 'persone', 'categorie', 'esercenti'],
			() => void invalidate('app:spese')
		)
	);

	let cerca = $state('');
	let persona = $state('');

	const filtrate = $derived(
		data.spese.filter(
			(s) =>
				(!persona || s.persona === persona) &&
				corrisponde(cerca, [
					s.expand?.esercente?.nome,
					s.expand?.persona?.nome,
					s.expand?.categoria?.nome,
					s.descrizione,
					s.testo_ocr
				])
		)
	);
	const gruppi = $derived(raggruppaPerMese(filtrate));
</script>

<svelte:head><title>{m.nav_expenses()} · {m.app_title()}</title></svelte:head>

<div class="mb-4 flex items-center justify-between gap-3">
	<h1 class="text-2xl font-semibold tracking-tight">{m.nav_expenses()}</h1>
	{#if data.spese.length}
		<span class="text-sm text-slate-500 dark:text-slate-400">
			{filtrate.length === 1
				? m.expenses_count_one()
				: m.expenses_count({ count: filtrate.length })}
		</span>
	{/if}
</div>

{#if data.spese.length === 0}
	<div class="flex flex-col items-center gap-3 card px-6 py-12 text-center">
		<span
			class="flex size-14 items-center justify-center rounded-full bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300"
		>
			<ReceiptText class="size-7" />
		</span>
		<h2 class="text-lg font-semibold">{m.expenses_empty_title()}</h2>
		<p class="max-w-sm text-sm text-slate-500 dark:text-slate-400">{m.expenses_empty_text()}</p>
		<a href={resolve('/spese/nuova')} class="mt-2 btn-primary">
			<Plus class="size-4" />{m.nav_new_expense()}
		</a>
	</div>
{:else}
	<div class="mb-4 space-y-3">
		<label class="relative block">
			<span class="sr-only">{m.search_placeholder()}</span>
			<Search
				class="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400"
			/>
			<input
				class="input pl-10"
				type="search"
				placeholder={m.search_placeholder()}
				bind:value={cerca}
			/>
		</label>
		{#if data.persone.length > 1}
			<div class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
				{@render chip('', m.filter_everyone())}
				{#each data.persone as p (p.id)}
					{@render chip(p.id, p.nome, p.colore)}
				{/each}
			</div>
		{/if}
	</div>

	{#if gruppi.length === 0}
		<p class="card px-4 py-8 text-center text-slate-500 dark:text-slate-400">
			{m.expenses_no_results()}
		</p>
	{/if}

	<div class="space-y-6">
		{#each gruppi as g (g.mese)}
			<section>
				<h2 class="mb-2 flex items-baseline justify-between px-1">
					<span class="font-semibold capitalize">{formatMonth(g.mese, getLocale())}</span>
					<span class="text-sm font-medium text-slate-500 tabular-nums dark:text-slate-400">
						{m.total()}
						{formatCents(g.totale_cent, getLocale())}
					</span>
				</h2>
				<ul class="divide-y divide-slate-100 overflow-hidden card dark:divide-slate-800">
					{#each g.voci as spesa (spesa.id)}
						<li><SpesaRiga {spesa} /></li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
{/if}

{#snippet chip(id: string, nome: string, colore?: string)}
	<button
		type="button"
		aria-pressed={persona === id}
		onclick={() => (persona = id)}
		class="flex shrink-0 items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 aria-pressed:border-brand-600 aria-pressed:bg-brand-600 aria-pressed:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
	>
		{#if colore}<span class="size-2.5 rounded-full" style:background-color={colore}></span>{/if}
		{nome}
	</button>
{/snippet}
