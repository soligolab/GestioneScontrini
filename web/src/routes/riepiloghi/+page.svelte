<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { formatCents, formatEuroTondi, formatPercent } from '#lib/money.js';
	import { formatMonth, formatMonthShort } from '#lib/dates.js';
	import { totale, totaliPer } from '#lib/aggregazioni.js';
	import {
		anniContinui,
		anniPresenti,
		colonne,
		esercentiPerAnno,
		mesiDaContare,
		mesiDellAnno,
		nellAnno,
		piuCaro,
		primiEAltri
	} from '#lib/riepilogo.js';
	import { seguiModifiche } from '#lib/data.js';
	import Colonne from '#lib/grafici/Colonne.svelte';
	import type { SerieGrafico } from '#lib/grafici/palette.js';
	import Legenda from '#lib/grafici/Legenda.svelte';
	import Barre from '#lib/grafici/Barre.svelte';
	import Segmenti from '#lib/grafici/Segmenti.svelte';
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import Table from '@lucide/svelte/icons/table';
	import ChartPie from '@lucide/svelte/icons/chart-pie';
	import type { Spesa } from '#lib/types.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	onMount(() =>
		seguiModifiche(
			['spese', 'persone', 'categorie', 'esercenti', 'fondi'],
			() => void invalidate('app:spese')
		)
	);

	const anni = $derived(anniPresenti(data.spese));
	// di partenza l'anno più recente con delle spese; null = tutti gli anni
	let scelta = $state<string | null | undefined>(undefined);
	const anno = $derived(scelta === undefined ? (anni[0] ?? null) : scelta);
	let tabella = $state(false);

	const loc = $derived(getLocale());
	const euro = (c: number) => formatCents(c, loc);
	const euroTondi = (c: number) => formatEuroTondi(c, loc);
	const percento = (q: number) => formatPercent(q, loc);

	const spese = $derived(nellAnno(data.spese, anno));
	const somma = $derived(totale(spese));
	const periodi = $derived(anno ? mesiDellAnno(anno) : anniContinui(data.spese));
	const etichetta = (p: string) => (p.length === 7 ? formatMonthShort(p, loc) : p);
	const etichettaLunga = (p: string) => (p.length === 7 ? formatMonth(p, loc) : p);

	// persone: dal totale più alto, che sta alla base delle colonne
	const perPersona = $derived(totaliPer(spese, (s) => s.persona));
	const persona = (id: string) => data.spese.find((s) => s.persona === id)?.expand?.persona;
	const serie: SerieGrafico[] = $derived(
		perPersona.map((v) => ({
			id: v.chiave,
			nome: persona(v.chiave)?.nome ?? '—',
			colore: persona(v.chiave)?.colore
		}))
	);
	const cols = $derived(colonne(spese, periodi, (s: Spesa) => s.persona));
	const massimo = $derived(piuCaro(cols));
	const media = $derived.by(() => {
		const n = mesiDaContare(spese, anno, new Date());
		return n ? Math.round(somma / n) : 0;
	});

	const perCategoria = $derived(
		totaliPer(spese, (s) => s.categoria).map((v) => {
			const c = data.spese.find((s) => s.categoria === v.chiave && v.chiave)?.expand?.categoria;
			return {
				id: v.chiave || '-',
				nome: c?.nome ?? m.summary_no_category(),
				valore: v.totale_cent,
				dettaglio:
					v.conteggio === 1 ? m.expenses_count_one() : m.expenses_count({ count: v.conteggio }),
				attenuata: !v.chiave
			};
		})
	);

	// solo se qualche spesa del periodo ha il fondo: altrimenti sarebbe un'unica barra "senza fondo"
	const perFondo = $derived.by(() => {
		const voci = totaliPer(spese, (s) => s.fondo);
		if (!voci.some((v) => v.chiave)) return [];
		return voci.map((v) => ({
			id: v.chiave || '-',
			nome:
				data.spese.find((s) => s.fondo === v.chiave && v.chiave)?.expand?.fondo?.nome ??
				m.summary_no_fund(),
			valore: v.totale_cent,
			dettaglio:
				v.conteggio === 1 ? m.expenses_count_one() : m.expenses_count({ count: v.conteggio }),
			attenuata: !v.chiave
		}));
	});

	const nomeEsercente = (id: string) =>
		data.spese.find((s) => s.esercente === id)?.expand?.esercente?.nome ?? '—';
	const esercenti = $derived.by(() => {
		const { primi, altri, quanti } = primiEAltri(
			totaliPer(spese, (s) => s.esercente),
			10
		);
		const conta = (n: number) =>
			n === 1 ? m.expenses_count_one() : m.expenses_count({ count: n });
		const righe = primi.map((v) => ({
			id: v.chiave,
			nome: nomeEsercente(v.chiave),
			valore: v.totale_cent,
			dettaglio: conta(v.conteggio)
		}));
		if (altri)
			righe.push({
				id: '-',
				nome: m.summary_others({ count: quanti }),
				valore: altri.totale_cent,
				dettaglio: conta(altri.conteggio),
				attenuata: true
			} as (typeof righe)[number]);
		return righe;
	});

	const tuttiGliAnni = $derived(anniContinui(data.spese));
	const tabellaEsercenti = $derived(
		esercentiPerAnno(data.spese, (s: Spesa) => s.esercente, tuttiGliAnni).slice(0, 15)
	);
</script>

<svelte:head><title>{m.nav_summaries()} · {m.app_title()}</title></svelte:head>

<h1 class="mb-4 text-2xl font-semibold tracking-tight">{m.nav_summaries()}</h1>

{#if data.spese.length === 0}
	<div class="flex flex-col items-center gap-3 card px-6 py-12 text-center">
		<span
			class="flex size-14 items-center justify-center rounded-full bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300"
		>
			<ChartPie class="size-7" />
		</span>
		<p class="max-w-sm text-sm text-slate-500 dark:text-slate-400">{m.summary_empty()}</p>
	</div>
{:else}
	<!-- filtro del periodo: una sola riga sopra tutti i grafici -->
	<div class="-mx-4 mb-5 overflow-x-auto px-4 md:mx-0 md:px-0">
		<div class="segmented" role="group" aria-label={m.summary_period()}>
			{#each anni as a (a)}
				<button type="button" aria-pressed={anno === a} onclick={() => (scelta = a)}>{a}</button>
			{/each}
			<button type="button" aria-pressed={anno === null} onclick={() => (scelta = null)}>
				{m.summary_all_years()}
			</button>
		</div>
	</div>

	<section class="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
		<div class="col-span-2 card p-4 md:col-span-1">
			<div class="text-sm text-slate-500 dark:text-slate-400">{m.total()}</div>
			<div class="mt-1 text-4xl font-semibold tracking-tight md:text-5xl" data-testid="totale">
				{euroTondi(somma)}
			</div>
		</div>
		<div class="card p-4">
			<div class="text-sm text-slate-500 dark:text-slate-400">{m.summary_count()}</div>
			<div class="mt-1 text-2xl font-semibold">{spese.length}</div>
		</div>
		<div class="card p-4">
			<div class="text-sm text-slate-500 dark:text-slate-400">{m.summary_monthly_avg()}</div>
			<div class="mt-1 text-2xl font-semibold">{euroTondi(media)}</div>
		</div>
		<div class="col-span-2 card p-4 md:col-span-1">
			<div class="text-sm text-slate-500 dark:text-slate-400">
				{anno ? m.summary_top_month() : m.summary_top_year()}
			</div>
			<div class="mt-1 text-2xl font-semibold">
				{#if massimo}
					<span class="capitalize">{etichettaLunga(massimo.periodo)}</span>
					<span class="block text-sm font-normal text-slate-500 dark:text-slate-400">
						{euroTondi(massimo.totale)}
					</span>
				{:else}—{/if}
			</div>
		</div>
	</section>

	<section class="mb-4 card p-4 md:p-5">
		<div class="mb-4 flex items-center justify-between gap-3">
			<h2 class="font-semibold">{anno ? m.summary_trend_month() : m.summary_trend_year()}</h2>
			<div class="segmented text-xs">
				<button type="button" aria-pressed={!tabella} onclick={() => (tabella = false)}>
					<ChartColumn class="size-4" /><span class="sr-only sm:not-sr-only">{m.show_chart()}</span>
				</button>
				<button type="button" aria-pressed={tabella} onclick={() => (tabella = true)}>
					<Table class="size-4" /><span class="sr-only sm:not-sr-only">{m.show_table()}</span>
				</button>
			</div>
		</div>
		{#if tabella}
			<div class="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
				<table class="w-full text-sm tabular-nums">
					<thead class="text-left text-slate-500 dark:text-slate-400">
						<tr>
							<th class="py-1.5 pr-3 font-medium">{anno ? m.col_month() : m.col_year()}</th>
							{#each serie as s (s.id)}<th class="px-3 py-1.5 text-right font-medium">
									{s.nome}
								</th>{/each}
							<th class="py-1.5 pl-3 text-right font-medium">{m.total()}</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-100 dark:divide-slate-800">
						{#each cols as c (c.periodo)}
							<tr>
								<td class="py-1.5 pr-3 capitalize">{etichettaLunga(c.periodo)}</td>
								{#each serie as s (s.id)}
									<td class="px-3 py-1.5 text-right">
										{c.valori[s.id] ? euro(c.valori[s.id]) : '—'}
									</td>
								{/each}
								<td class="py-1.5 pl-3 text-right font-semibold">
									{c.totale ? euro(c.totale) : '—'}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}
			<Colonne
				colonne={cols}
				{serie}
				{etichetta}
				{etichettaLunga}
				formato={euro}
				formatoAsse={euroTondi}
				descrizione={m.summary_chart_desc({
					period: (anno ? m.col_month() : m.col_year()).toLowerCase()
				})}
			/>
			{#if serie.length > 1}
				<div class="mt-3"><Legenda voci={serie} /></div>
			{/if}
		{/if}
	</section>

	<div class="mb-4 grid gap-4 md:grid-cols-2">
		<section class="card p-4 md:p-5">
			<h2 class="mb-4 font-semibold">{m.summary_by_person()}</h2>
			<Segmenti
				parti={perPersona.map((v) => ({
					id: v.chiave,
					nome: persona(v.chiave)?.nome ?? '—',
					valore: v.totale_cent,
					colore: persona(v.chiave)?.colore
				}))}
				formato={euroTondi}
				percentuale={percento}
				descrizione={m.summary_by_person()}
			/>
		</section>
		<section class="card p-4 md:p-5">
			<h2 class="mb-4 font-semibold">{m.summary_by_category()}</h2>
			<Barre righe={perCategoria} formato={euroTondi} />
		</section>
	</div>

	{#if perFondo.length}
		<section class="mb-4 card p-4 md:p-5">
			<h2 class="mb-4 font-semibold">{m.summary_by_fund()}</h2>
			<Barre righe={perFondo} formato={euroTondi} />
		</section>
	{/if}

	<section class="mb-4 card p-4 md:p-5">
		<h2 class="mb-4 font-semibold">{m.summary_top_merchants()}</h2>
		<Barre righe={esercenti} formato={euroTondi} />
	</section>

	{#if tuttiGliAnni.length > 1}
		<section class="card p-4 md:p-5">
			<h2 class="mb-4 font-semibold">{m.summary_merchants_by_year()}</h2>
			<div class="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
				<table class="w-full text-sm tabular-nums">
					<thead class="text-left text-slate-500 dark:text-slate-400">
						<tr>
							<th class="py-1.5 pr-3 font-medium">{m.col_merchant()}</th>
							{#each tuttiGliAnni as a (a)}<th class="px-3 py-1.5 text-right font-medium">
									{a}
								</th>{/each}
							<th class="py-1.5 pl-3 text-right font-medium">{m.total()}</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-100 dark:divide-slate-800">
						{#each tabellaEsercenti as r (r.chiave)}
							<tr>
								<td class="max-w-32 truncate py-1.5 pr-3 sm:max-w-56">{nomeEsercente(r.chiave)}</td>
								{#each tuttiGliAnni as a (a)}
									<td class="px-3 py-1.5 text-right">
										{r.perAnno[a] ? euroTondi(r.perAnno[a]) : '—'}
									</td>
								{/each}
								<td class="py-1.5 pl-3 text-right font-semibold">{euroTondi(r.totale)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/if}
{/if}
