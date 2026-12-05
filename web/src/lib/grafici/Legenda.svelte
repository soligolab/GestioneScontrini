<script lang="ts">
	import { coloreTema } from './palette.js';

	interface Props {
		voci: { id: string; nome: string; colore?: string; dettaglio?: string }[];
	}
	let { voci }: Props = $props();
</script>

<ul class="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-slate-600 dark:text-slate-300">
	{#each voci as v (v.id)}
		<li class="flex items-center gap-1.5">
			<span class="size-2.5 shrink-0 rounded-full" style:background-color={coloreTema(v.colore)}
			></span>
			<span>{v.nome}</span>
			{#if v.dettaglio}<span class="text-slate-500 tabular-nums dark:text-slate-400">
					{v.dettaglio}
				</span>{/if}
		</li>
	{/each}
</ul>
