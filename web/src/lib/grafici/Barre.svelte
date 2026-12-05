<!--
	Barre orizzontali di una sola serie (es. per categoria, per esercente): barre sottili, angolo
	arrotondato in fondo, valore subito dopo la barra. Il nome della riga dice di cosa si tratta.
-->
<script lang="ts">
	interface Riga {
		id: string;
		nome: string;
		valore: number;
		/** testo al passaggio (es. "12 spese") */
		dettaglio?: string;
		/** riga di riepilogo ("Altri"), in grigio */
		attenuata?: boolean;
	}
	interface Props {
		righe: Riga[];
		formato: (cent: number) => string;
	}
	let { righe, formato }: Props = $props();

	const massimo = $derived(Math.max(1, ...righe.map((r) => r.valore)));
</script>

<ul class="space-y-2.5">
	{#each righe as r (r.id)}
		<li
			class="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 text-sm sm:grid-cols-[minmax(0,12rem)_1fr]"
			title={r.dettaglio ? `${r.nome} · ${formato(r.valore)} · ${r.dettaglio}` : undefined}
		>
			<span
				class="truncate {r.attenuata
					? 'text-slate-500 dark:text-slate-400'
					: 'text-slate-700 dark:text-slate-200'}"
			>
				{r.nome}
			</span>
			<span class="flex min-w-0 items-center gap-2">
				<span
					class="h-2.5 shrink-0 rounded-r {r.attenuata
						? 'bg-slate-400 dark:bg-slate-500'
						: 'bg-brand-600 dark:bg-brand-500'}"
					style:width="calc((100% - 5.5rem) * {Math.max(0, r.valore) / massimo})"
				></span>
				<span class="shrink-0 font-medium text-slate-700 tabular-nums dark:text-slate-200">
					{formato(r.valore)}
				</span>
			</span>
		</li>
	{/each}
</ul>
