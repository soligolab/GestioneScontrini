<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { invalidate, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { formatCents, formatEuroTondi, formatPercent, parseAmountToCents } from '#lib/money.js';
	import { formatMonthShort } from '#lib/dates.js';
	import { totale, totaliPer } from '#lib/aggregazioni.js';
	import { anniPresenti } from '#lib/riepilogo.js';
	import { seguiModifiche } from '#lib/data.js';
	import {
		applica,
		daQuery,
		filtriVuoti,
		inQuery,
		ordina,
		quantiAttivi,
		SENZA_CATEGORIA,
		SENZA_FONDO,
		type Ordine
	} from '#lib/filtri.js';
	import Chips from '#lib/components/Chips.svelte';
	import SceltaMultipla from '#lib/components/SceltaMultipla.svelte';
	import SpesaRiga from '#lib/components/SpesaRiga.svelte';
	import Segmenti from '#lib/grafici/Segmenti.svelte';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
	import FileText from '@lucide/svelte/icons/file-text';
	import { csv, descriviFiltri, nomeFile, righeExport, scarica } from '#lib/export.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	onMount(() =>
		seguiModifiche(
			['spese', 'persone', 'categorie', 'esercenti', 'fondi'],
			() => void invalidate('app:spese')
		)
	);

	// la selezione parte dall'indirizzo e ci viene riscritta a ogni modifica
	const iniziali = untrack(() => daQuery(page.url.searchParams));
	let filtri = $state(iniziali);
	let ordine = $state<Ordine>('data');
	let pannello = $state(false); // sul telefono i filtri stanno in un pannello che si apre
	let quanti = $state(100);

	const centesimiInTesto = (c: number | null) =>
		c === null ? '' : (c / 100).toFixed(2).replace('.', getLocale() === 'en' ? '.' : ',');
	let minimo = $state(centesimiInTesto(iniziali.min));
	let massimo = $state(centesimiInTesto(iniziali.max));
	const importo = (testo: string) => (testo.trim() ? parseAmountToCents(testo) : null);
	const minNonValido = $derived(!!minimo.trim() && importo(minimo) === null);
	const maxNonValido = $derived(!!massimo.trim() && importo(massimo) === null);

	$effect(() => {
		filtri.min = importo(minimo);
		filtri.max = importo(massimo);
	});

	$effect(() => {
		const q = inQuery(filtri).toString();
		// stessa pagina, cambia solo la query: il percorso arriva già risolto da page.url
		// (letto con untrack, altrimenti la riscrittura dell'indirizzo farebbe ripartire l'effetto)
		const percorso = untrack(() => page.url.pathname);
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void replaceState(q ? `${percorso}?${q}` : percorso, {});
	});

	function azzera() {
		filtri = filtriVuoti();
		minimo = '';
		massimo = '';
	}

	const loc = $derived(getLocale());
	const risultati = $derived(ordina(applica(data.spese, filtri), ordine));
	const somma = $derived(totale(risultati));
	const attivi = $derived(quantiAttivi(filtri));

	const vociPersone = $derived(
		data.persone.map((p) => ({ id: p.id, nome: p.nome, colore: p.colore }))
	);
	const vociCategorie = $derived([
		...data.categorie.map((c) => ({ id: c.id, nome: c.nome, colore: c.colore })),
		{ id: SENZA_CATEGORIA, nome: m.summary_no_category() }
	]);
	const vociFondi = $derived([
		...data.fondi.map((f) => ({ id: f.id, nome: f.nome, colore: f.colore })),
		{ id: SENZA_FONDO, nome: m.summary_no_fund() }
	]);
	const vociAnni = $derived(anniPresenti(data.spese).map((a) => ({ id: a, nome: a })));
	const vociMesi = $derived(
		Array.from({ length: 12 }, (_, i) => {
			const mm = String(i + 1).padStart(2, '0');
			const nome = formatMonthShort(`2024-${mm}`, loc);
			return { id: mm, nome: nome.charAt(0).toLocaleUpperCase(loc) + nome.slice(1) };
		})
	);
	const perPersona = $derived(
		totaliPer(risultati, (s) => s.persona).map((v) => {
			const p = data.persone.find((x) => x.id === v.chiave);
			return { id: v.chiave, nome: p?.nome ?? '—', valore: v.totale_cent, colore: p?.colore };
		})
	);

	// --- export: esattamente i risultati, nell'ordine scelto ---
	let esportando = $state<'' | 'csv' | 'pdf'>('');
	let erroreExport = $state('');

	async function esporta(formato: 'csv' | 'pdf') {
		esportando = formato;
		erroreExport = '';
		try {
			const righe = righeExport(risultati);
			if (formato === 'csv') {
				scarica(new Blob([csv(righe, loc)], { type: 'text/csv;charset=utf-8' }), nomeFile('csv'));
			} else {
				// pdfmake e i suoi font si caricano solo adesso
				const { creaPdf } = await import('#lib/export-pdf.js');
				const filtriInParole = descriviFiltri(filtri, data, loc);
				scarica(await creaPdf({ righe, filtri: filtriInParole, locale: loc }), nomeFile('pdf'));
			}
		} catch (e) {
			console.error(e);
			erroreExport = m.export_error();
		} finally {
			esportando = '';
		}
	}
</script>

<svelte:head><title>{m.nav_analysis()} · {m.app_title()}</title></svelte:head>

<div class="mb-4 flex items-center justify-between gap-3">
	<h1 class="text-2xl font-semibold tracking-tight">{m.nav_analysis()}</h1>
	<button
		type="button"
		class="btn-secondary lg:hidden"
		aria-expanded={pannello}
		aria-controls="filtri"
		onclick={() => (pannello = !pannello)}
	>
		<SlidersHorizontal class="size-4" />{m.filters()}
		{#if attivi}<span
				class="rounded-full bg-brand-600 px-1.5 text-xs leading-5 font-semibold text-white"
			>
				{attivi}
			</span>{/if}
	</button>
</div>

<div class="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
	<section
		id="filtri"
		aria-label={m.filters()}
		class="space-y-5 card p-4 lg:sticky lg:top-6 lg:block {pannello ? '' : 'hidden'}"
	>
		<div class="flex items-center justify-between">
			<h2 class="font-semibold">{m.filters()}</h2>
			<button type="button" class="btn-ghost px-2 py-1" disabled={!attivi} onclick={azzera}>
				<RotateCcw class="size-4" />{m.filters_reset()}
			</button>
		</div>
		<div>
			<label class="label" for="testo">{m.filter_text()}</label>
			<input
				id="testo"
				class="input"
				type="search"
				placeholder={m.search_placeholder()}
				bind:value={filtri.testo}
			/>
		</div>
		{#if vociPersone.length}
			<Chips etichetta={m.filter_people()} voci={vociPersone} bind:scelti={filtri.persone} />
		{/if}
		<Chips etichetta={m.filter_categories()} voci={vociCategorie} bind:scelti={filtri.categorie} />
		<SceltaMultipla
			id="esercenti"
			etichetta={m.filter_merchants()}
			segnaposto={m.filter_merchant_search()}
			voci={data.esercenti.map((e) => ({ id: e.id, nome: e.nome }))}
			bind:scelti={filtri.esercenti}
		/>
		{#if data.fondi.length}
			<Chips etichetta={m.filter_funds()} voci={vociFondi} bind:scelti={filtri.fondi} />
		{/if}
		{#if vociAnni.length}
			<Chips etichetta={m.filter_years()} voci={vociAnni} bind:scelti={filtri.anni} />
		{/if}
		<Chips etichetta={m.filter_months()} voci={vociMesi} bind:scelti={filtri.mesi} />
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label class="label" for="da">{m.filter_from()}</label>
				<input id="da" class="input" type="date" bind:value={filtri.da} />
			</div>
			<div>
				<label class="label" for="a">{m.filter_to()}</label>
				<input id="a" class="input" type="date" bind:value={filtri.a} />
			</div>
			<div>
				<label class="label" for="min">{m.filter_min()}</label>
				<input
					id="min"
					class="input"
					inputmode="decimal"
					placeholder="0,00"
					aria-invalid={minNonValido}
					bind:value={minimo}
				/>
				{#if minNonValido}<p class="mt-1 text-xs text-red-600">{m.amount_invalid()}</p>{/if}
			</div>
			<div>
				<label class="label" for="max">{m.filter_max()}</label>
				<input
					id="max"
					class="input"
					inputmode="decimal"
					placeholder="0,00"
					aria-invalid={maxNonValido}
					bind:value={massimo}
				/>
				{#if maxNonValido}<p class="mt-1 text-xs text-red-600">{m.amount_invalid()}</p>{/if}
			</div>
		</div>
	</section>

	<div class="min-w-0 space-y-4">
		<section class="card p-4 md:p-5">
			<div class="mb-3 flex items-center justify-end gap-2">
				<span class="mr-auto text-sm text-slate-500 dark:text-slate-400">{m.export_label()}</span>
				<button
					type="button"
					class="btn-secondary px-3 py-1.5"
					disabled={!risultati.length || esportando !== ''}
					onclick={() => esporta('csv')}
				>
					<FileSpreadsheet class="size-4" />{m.export_csv()}
				</button>
				<button
					type="button"
					class="btn-secondary px-3 py-1.5"
					disabled={!risultati.length || esportando !== ''}
					aria-busy={esportando === 'pdf'}
					onclick={() => esporta('pdf')}
				>
					<FileText class="size-4" />{esportando === 'pdf' ? m.loading() : m.export_pdf()}
				</button>
			</div>
			{#if erroreExport}<p class="mb-3 text-sm text-red-600" role="alert">{erroreExport}</p>{/if}
			<div class="flex flex-wrap items-end gap-x-8 gap-y-3">
				<div>
					<div class="text-sm text-slate-500 dark:text-slate-400">{m.total()}</div>
					<div class="text-4xl font-semibold tracking-tight" data-testid="totale-analisi">
						{formatCents(somma, loc)}
					</div>
				</div>
				<div>
					<div class="text-sm text-slate-500 dark:text-slate-400">{m.summary_count()}</div>
					<div class="text-2xl font-semibold" data-testid="conteggio-analisi">
						{risultati.length}
					</div>
				</div>
				<div>
					<div class="text-sm text-slate-500 dark:text-slate-400">{m.analysis_average()}</div>
					<div class="text-2xl font-semibold">
						{risultati.length ? formatCents(Math.round(somma / risultati.length), loc) : '—'}
					</div>
				</div>
			</div>
			{#if perPersona.length > 1}
				<div class="mt-5">
					<Segmenti
						parti={perPersona}
						formato={(c: number) => formatEuroTondi(c, loc)}
						percentuale={(q: number) => formatPercent(q, loc)}
						descrizione={m.summary_by_person()}
					/>
				</div>
			{/if}
		</section>

		{#if risultati.length === 0}
			<p class="card px-4 py-8 text-center text-slate-500 dark:text-slate-400">
				{m.analysis_none()}
			</p>
		{:else}
			<section>
				<div class="mb-2 flex items-center justify-between gap-3 px-1">
					<span class="text-sm text-slate-500 dark:text-slate-400">{m.sort_by()}</span>
					<div class="segmented text-xs">
						<button
							type="button"
							aria-pressed={ordine === 'data'}
							onclick={() => (ordine = 'data')}
						>
							{m.sort_date()}
						</button>
						<button
							type="button"
							aria-pressed={ordine === 'importo'}
							onclick={() => (ordine = 'importo')}
						>
							{m.sort_amount()}
						</button>
					</div>
				</div>
				<ul class="divide-y divide-slate-100 overflow-hidden card dark:divide-slate-800">
					{#each risultati.slice(0, quanti) as spesa (spesa.id)}
						<li><SpesaRiga {spesa} /></li>
					{/each}
				</ul>
				{#if risultati.length > quanti}
					<div class="mt-3 text-center">
						<button type="button" class="btn-secondary" onclick={() => (quanti += 100)}>
							{m.show_more({ count: Math.min(100, risultati.length - quanti) })}
						</button>
					</div>
				{/if}
			</section>
		{/if}
	</div>
</div>
