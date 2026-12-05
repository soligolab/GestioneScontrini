<!--
	Colonne impilate (es. spesa per mese divisa per persona), in SVG.
	Colonne sottili con l'angolo arrotondato in cima, 2px di stacco tra i segmenti, griglia leggera,
	un solo valore scritto (la colonna più alta) e il dettaglio al passaggio, al tocco o col tasto Tab.
-->
<script lang="ts">
	import { tacche, type Colonna } from '#lib/riepilogo.js';
	import { coloreTema, type SerieGrafico } from './palette.js';

	interface Props {
		colonne: Colonna[];
		/** dal basso verso l'alto */
		serie: SerieGrafico[];
		etichetta: (periodo: string) => string;
		etichettaLunga: (periodo: string) => string;
		formato: (cent: number) => string;
		formatoAsse: (cent: number) => string;
		descrizione: string;
	}
	let { colonne, serie, etichetta, etichettaLunga, formato, formatoAsse, descrizione }: Props =
		$props();

	const ALTEZZA = 220;
	const SOPRA = 22;
	const SOTTO = 24;
	const STACCO = 2;
	const area = ALTEZZA - SOPRA - SOTTO;

	let larghezza = $state(0);
	let attivo = $state<number | null>(null);

	// le note di credito (importi negativi) non si disegnano: restano nei totali e nel dettaglio
	const positivo = (c: Colonna) =>
		serie.reduce((acc, s) => acc + Math.max(0, c.valori[s.id] ?? 0), 0);

	const assi = $derived(tacche(Math.max(0, ...colonne.map(positivo))));
	const cima = $derived(assi.at(-1) || 1);
	const sinistra = $derived(Math.max(...assi.map((t) => formatoAsse(t).length)) * 6.5 + 10);
	const banda = $derived(colonne.length ? Math.max(0, larghezza - sinistra) / colonne.length : 0);
	const spessore = $derived(Math.max(4, Math.min(24, banda * 0.6)));
	const ogni = $derived(banda < 26 ? 2 : 1); // con poco spazio un'etichetta sì e una no
	const massima = $derived(
		colonne.reduce((iMax, c, i) => (positivo(c) > positivo(colonne[iMax]) ? i : iMax), 0)
	);

	const y = (v: number) => SOPRA + area - (v / cima) * area;
	const centro = (i: number) => sinistra + banda * (i + 0.5);

	function segmenti(c: Colonna) {
		const out: { s: SerieGrafico; da: number; a: number }[] = [];
		let base = 0;
		for (const s of serie) {
			const v = Math.max(0, c.valori[s.id] ?? 0);
			if (!v) continue;
			out.push({ s, da: base, a: base + v });
			base += v;
		}
		return out;
	}

	/** Rettangolo con i due angoli in alto arrotondati (la base resta squadrata sull'asse). */
	function cimaArrotondata(x: number, yt: number, w: number, h: number) {
		const r = Math.min(4, h, w / 2);
		const yb = yt + h;
		return `M${x},${yb}V${yt + r}Q${x},${yt} ${x + r},${yt}H${x + w - r}Q${x + w},${yt} ${x + w},${yt + r}V${yb}Z`;
	}

	const dettaglio = $derived(attivo === null ? null : colonne[attivo]);
	const posizioneTooltip = $derived(
		attivo === null ? 0 : Math.min(Math.max(centro(attivo), 90), Math.max(90, larghezza - 90))
	);
</script>

<div class="relative" bind:clientWidth={larghezza}>
	{#if larghezza > 0}
		<svg
			width={larghezza}
			height={ALTEZZA}
			role="group"
			aria-label={descrizione}
			onpointerleave={(e) => e.pointerType === 'mouse' && (attivo = null)}
		>
			<!-- griglia e tacche -->
			{#each assi as t (t)}
				<line
					x1={sinistra}
					x2={larghezza}
					y1={y(t)}
					y2={y(t)}
					class={t === 0
						? 'stroke-slate-300 dark:stroke-slate-600'
						: 'stroke-slate-200 dark:stroke-slate-800'}
					stroke-width="1"
					shape-rendering="crispEdges"
				/>
				<text
					x={sinistra - 8}
					y={y(t)}
					dy="0.32em"
					text-anchor="end"
					class="fill-slate-500 text-[11px] tabular-nums dark:fill-slate-400"
				>
					{formatoAsse(t)}
				</text>
			{/each}

			{#if attivo !== null}
				<rect
					x={sinistra + banda * attivo + 1}
					y={SOPRA - 4}
					width={Math.max(0, banda - 2)}
					height={area + 4}
					rx="6"
					class="fill-slate-100 dark:fill-slate-800/60"
				/>
			{/if}

			{#each colonne as c, i (c.periodo)}
				{@const x = centro(i) - spessore / 2}
				{@const parti = segmenti(c)}
				{#each parti as p, j (p.s.id)}
					{@const yt = y(p.a)}
					{@const h = y(p.da) - yt - (j > 0 ? STACCO : 0)}
					{#if h > 0.5}
						{#if j === parti.length - 1}
							<path d={cimaArrotondata(x, yt, spessore, h)} fill={coloreTema(p.s.colore)} />
						{:else}
							<rect {x} y={yt} width={spessore} height={h} fill={coloreTema(p.s.colore)} />
						{/if}
					{/if}
				{/each}
				{#if i === massima && positivo(c) > 0}
					<text
						x={centro(i)}
						y={y(positivo(c)) - 6}
						text-anchor="middle"
						class="fill-slate-700 text-[11px] font-semibold dark:fill-slate-200"
					>
						{formatoAsse(c.totale)}
					</text>
				{/if}
				{#if i % ogni === 0}
					<text
						x={centro(i)}
						y={ALTEZZA - 6}
						text-anchor="middle"
						class="fill-slate-500 text-[11px] capitalize dark:fill-slate-400"
					>
						{etichetta(c.periodo)}
					</text>
				{/if}
				<!-- bersaglio largo quanto la banda: più facile da colpire della colonna -->
				<rect
					x={sinistra + banda * i}
					y={SOPRA - 4}
					width={banda}
					height={area + SOTTO}
					fill="transparent"
					role="button"
					tabindex="0"
					aria-label="{etichettaLunga(c.periodo)}: {formato(c.totale)}"
					class="cursor-pointer outline-none"
					onpointerenter={(e) => e.pointerType === 'mouse' && (attivo = i)}
					onpointerdown={() => (attivo = attivo === i ? null : i)}
					onfocus={() => (attivo = i)}
					onblur={() => (attivo = null)}
					onkeydown={(e) => e.key === 'Escape' && (attivo = null)}
				/>
			{/each}
		</svg>
	{/if}

	{#if dettaglio}
		<div
			class="pointer-events-none absolute top-0 z-10 w-44 -translate-x-1/2 -translate-y-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900"
			style:left="{posizioneTooltip}px"
		>
			<div class="flex items-baseline justify-between gap-2">
				<span class="font-medium capitalize">{etichettaLunga(dettaglio.periodo)}</span>
				<span class="font-semibold tabular-nums">{formato(dettaglio.totale)}</span>
			</div>
			{#each serie.filter((s) => dettaglio.valori[s.id]) as s (s.id)}
				<div
					class="mt-1 flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300"
				>
					<span class="flex min-w-0 items-center gap-1.5">
						<span class="size-2 shrink-0 rounded-full" style:background-color={coloreTema(s.colore)}
						></span>
						<span class="truncate">{s.nome}</span>
					</span>
					<span class="tabular-nums">{formato(dettaglio.valori[s.id])}</span>
				</div>
			{/each}
		</div>
	{/if}
</div>
