<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ClientResponseError } from 'pocketbase';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { formatEuroTondi } from '#lib/money.js';
	import { corrisponde, totaliPer } from '#lib/aggregazioni.js';
	import { possibiliDoppioni } from '#lib/doppioni.js';
	import {
		coloreDa,
		creaVoce,
		seguiModifiche,
		unisciVoci,
		type TipoAnagrafica
	} from '#lib/data.js';
	import { coloreTema } from '#lib/grafici/palette.js';
	import type { VoceModificabile } from '#lib/types.js';
	import AnagraficaEditor from '#lib/components/AnagraficaEditor.svelte';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Merge from '@lucide/svelte/icons/merge';
	import Plus from '@lucide/svelte/icons/plus';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const aggiorna = () => void invalidate('app:anagrafiche');
	onMount(() => seguiModifiche(['spese', 'persone', 'categorie', 'esercenti', 'fondi'], aggiorna));

	const SCHEDE: { tipo: TipoAnagrafica; etichetta: () => string }[] = [
		{ tipo: 'esercenti', etichetta: m.filter_merchants },
		{ tipo: 'categorie', etichetta: m.filter_categories },
		{ tipo: 'persone', etichetta: m.filter_people },
		{ tipo: 'fondi', etichetta: m.filter_funds }
	];
	const CAMPO = {
		persone: 'persona',
		categorie: 'categoria',
		esercenti: 'esercente',
		fondi: 'fondo'
	} as const;

	let tipo = $state<TipoAnagrafica>('esercenti');
	let cerca = $state('');
	let ordine = $state<'nome' | 'spese'>('nome');
	let aperta = $state<string | null>(null);
	let nuovo = $state('');
	let erroreNuovo = $state('');
	let avviso = $state<{ testo: string; errore: boolean } | null>(null);
	let unendo = $state('');

	const loc = $derived(getLocale());
	const voci = $derived<VoceModificabile[]>(data[tipo]);
	const utilizzo = $derived(
		new Map(totaliPer(data.spese, (s) => s[CAMPO[tipo]]).map((t) => [t.chiave, t]))
	);
	const spesePer = (id: string) => utilizzo.get(id)?.conteggio ?? 0;
	const doppioni = $derived(possibiliDoppioni(voci, spesePer));
	const elenco = $derived.by(() => {
		const trovate = voci.filter((v) => corrisponde(cerca, [v.nome, v.piva]));
		const perNome = (a: VoceModificabile, b: VoceModificabile) =>
			a.nome.localeCompare(b.nome, loc, { sensitivity: 'base' });
		return trovate.toSorted((a, b) =>
			ordine === 'spese' ? spesePer(b.id) - spesePer(a.id) || perNome(a, b) : perNome(a, b)
		);
	});
	const nomePersona = (id?: string) => data.persone.find((p) => p.id === id)?.nome;
	const nomeCategoria = (id?: string) => data.categorie.find((c) => c.id === id)?.nome;

	function scegli(t: TipoAnagrafica) {
		tipo = t;
		aperta = null;
		cerca = '';
		erroreNuovo = '';
	}

	function mostra(testo: string, errore = false) {
		const questo = { testo, errore };
		avviso = questo;
		setTimeout(() => avviso === questo && (avviso = null), 6000);
	}

	async function aggiungi(e: SubmitEvent) {
		e.preventDefault();
		const nome = nuovo.trim();
		if (!nome) return;
		erroreNuovo = '';
		try {
			const dati: Partial<VoceModificabile> = { nome };
			if (tipo !== 'esercenti') dati.colore = coloreDa(nome);
			if (tipo === 'persone') dati.attiva = true;
			await creaVoce(tipo, dati);
			nuovo = '';
			aggiorna();
		} catch (err) {
			const dati =
				err instanceof ClientResponseError
					? (err.response?.data as Record<string, { code?: string }> | undefined)
					: undefined;
			erroreNuovo =
				dati?.nome?.code === 'validation_not_unique'
					? m.name_taken()
					: m.error_saving({ error: err instanceof Error ? err.message : String(err) });
		}
	}

	async function unisciCoppia(da: VoceModificabile, a: VoceModificabile) {
		unendo = da.id;
		try {
			const spostate = await unisciVoci(tipo, da.id, a.id);
			mostra(m.merge_done({ count: spostate, to: a.nome }));
			aggiorna();
		} catch (err) {
			mostra(m.merge_error({ error: err instanceof Error ? err.message : String(err) }), true);
		} finally {
			unendo = '';
		}
	}

	function conteggio(n: number) {
		return n === 1 ? m.expenses_count_one() : m.expenses_count({ count: n });
	}
</script>

<svelte:head><title>{m.registry_title()} · {m.app_title()}</title></svelte:head>

<a href={resolve('/impostazioni')} class="mb-2 -ml-3 btn-ghost px-3 py-1.5">
	<ArrowLeft class="size-4" />{m.nav_settings()}
</a>
<h1 class="mb-5 text-2xl font-semibold tracking-tight">{m.registry_title()}</h1>

<div class="mb-4 segmented w-full sm:w-auto">
	{#each SCHEDE as s (s.tipo)}
		<button
			type="button"
			class="flex-1 sm:flex-none"
			aria-pressed={tipo === s.tipo}
			onclick={() => scegli(s.tipo)}
		>
			{s.etichetta()}
			<span class="ml-1 tabular-nums opacity-70">{data[s.tipo].length}</span>
		</button>
	{/each}
</div>

<form class="mb-4 flex flex-wrap items-start gap-3" onsubmit={aggiungi}>
	<div class="min-w-48 flex-1 sm:max-w-sm">
		<input
			class="input"
			placeholder={m.registry_new_name()}
			aria-label={m.registry_new_name()}
			maxlength={tipo === 'esercenti' ? 120 : 60}
			bind:value={nuovo}
		/>
		{#if erroreNuovo}
			<p class="mt-1 text-sm text-red-600 dark:text-red-400" role="alert">{erroreNuovo}</p>
		{/if}
	</div>
	<button class="btn-primary" type="submit" disabled={!nuovo.trim()}>
		<Plus class="size-4" />{m.registry_add()}
	</button>
</form>

{#if avviso}
	<p
		class="mb-4 rounded-lg px-3 py-2 text-sm {avviso.errore
			? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300'
			: 'bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200'}"
		role={avviso.errore ? 'alert' : 'status'}
	>
		{avviso.testo}
	</p>
{/if}

{#if doppioni.length}
	<section class="mb-4 card border-amber-300 p-4 dark:border-amber-800">
		<h2 class="flex items-center gap-2 font-semibold">
			<Merge class="size-5 text-amber-600 dark:text-amber-400" />{m.duplicates_title()}
		</h2>
		<p class="mb-3 text-sm text-slate-500 dark:text-slate-400">{m.duplicates_text()}</p>
		<ul class="space-y-2">
			{#each doppioni as d (d.da.id)}
				<li class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
					<span class="min-w-0">
						<span class="font-medium">{d.da.nome}</span>
						<span class="text-slate-500">({spesePer(d.da.id)})</span>
					</span>
					<ArrowRight class="size-4 shrink-0 text-slate-400" />
					<span class="min-w-0">
						<span class="font-medium">{d.a.nome}</span>
						<span class="text-slate-500">({spesePer(d.a.id)})</span>
					</span>
					<button
						type="button"
						class="ml-auto btn-secondary px-3 py-1.5"
						disabled={!!unendo}
						onclick={() => unisciCoppia(d.da, d.a)}
					>
						{m.merge()}
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<div class="mb-3 flex flex-wrap items-center gap-3">
	<input
		class="input max-w-xs flex-1"
		type="search"
		placeholder={m.registry_search()}
		aria-label={m.registry_search()}
		bind:value={cerca}
	/>
	<div class="segmented text-xs">
		<button type="button" aria-pressed={ordine === 'nome'} onclick={() => (ordine = 'nome')}>
			{m.sort_name()}
		</button>
		<button type="button" aria-pressed={ordine === 'spese'} onclick={() => (ordine = 'spese')}>
			{m.summary_count()}
		</button>
	</div>
</div>

<ul
	class="divide-y divide-slate-100 overflow-hidden card dark:divide-slate-800"
	aria-label={SCHEDE.find((s) => s.tipo === tipo)?.etichetta()}
>
	{#each elenco as v (v.id)}
		{@const u = utilizzo.get(v.id)}
		<li>
			<button
				type="button"
				class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
				aria-expanded={aperta === v.id}
				onclick={() => (aperta = aperta === v.id ? null : v.id)}
			>
				{#if tipo !== 'esercenti'}
					<span class="size-3 shrink-0 rounded-full" style:background-color={coloreTema(v.colore)}
					></span>
				{/if}
				<span class="min-w-0 flex-1">
					<span class="block truncate font-medium">{v.nome}</span>
					<span class="block truncate text-sm text-slate-500 dark:text-slate-400">
						{conteggio(u?.conteggio ?? 0)}
						{#if nomeCategoria(v.categoria_predefinita)}· {nomeCategoria(
								v.categoria_predefinita
							)}{/if}
						{#if nomePersona(v.persona)}· {nomePersona(v.persona)}{/if}
						{#if v.piva}· {m.field_vat()} {v.piva}{/if}
						{#if tipo === 'persone' && !v.attiva}· {m.registry_inactive()}{/if}
					</span>
				</span>
				{#if u}
					<span class="text-sm text-slate-600 tabular-nums dark:text-slate-300">
						{formatEuroTondi(u.totale_cent, loc)}
					</span>
				{/if}
				<ChevronDown
					class="size-4 shrink-0 text-slate-400 transition-transform {aperta === v.id
						? 'rotate-180'
						: ''}"
				/>
			</button>
			{#if aperta === v.id}
				<div class="border-t border-slate-100 px-4 py-4 dark:border-slate-800">
					<AnagraficaEditor
						{tipo}
						voce={v}
						spese={u?.conteggio ?? 0}
						altre={voci.filter((x) => x.id !== v.id)}
						categorie={data.categorie}
						persone={data.persone}
						onchiudi={() => {
							aperta = null;
							aggiorna();
						}}
						onunita={(testo: string) => {
							aperta = null;
							mostra(testo);
							aggiorna();
						}}
					/>
				</div>
			{/if}
		</li>
	{:else}
		<li class="px-4 py-6 text-center text-sm text-slate-500">{m.registry_empty()}</li>
	{/each}
</ul>
