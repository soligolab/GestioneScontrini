<script lang="ts">
	import { resolve } from '$app/paths';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { m } from '#lib/paraglide/messages.js';
	import { formatCents } from '#lib/money.js';
	import { formatDay, toYmd } from '#lib/dates.js';
	import type { Spesa } from '#lib/types.js';
	import Paperclip from '@lucide/svelte/icons/paperclip';

	let { spesa }: { spesa: Spesa } = $props();

	const esercente = $derived(spesa.expand?.esercente?.nome ?? '—');
	const categoria = $derived(spesa.expand?.categoria);
	const colore = $derived(categoria?.colore || '#64748b');
	const dettagli = $derived(
		[spesa.expand?.persona?.nome, categoria?.nome, spesa.descrizione].filter(Boolean).join(' · ')
	);
</script>

<a
	href={resolve('/spese/[id]', { id: spesa.id })}
	class="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
>
	<span
		class="flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
		style:background-color={colore}
		aria-hidden="true"
	>
		{esercente.charAt(0).toUpperCase()}
	</span>
	<span class="min-w-0 flex-1">
		<span class="flex items-center gap-1.5 font-medium">
			<span class="truncate">{esercente}</span>
			{#if spesa.ricevute.length}
				<Paperclip class="size-3.5 shrink-0 text-slate-400" aria-label={m.receipt_attached()} />
			{/if}
		</span>
		<span class="block truncate text-sm text-slate-500 dark:text-slate-400">{dettagli}</span>
	</span>
	<span class="shrink-0 text-right">
		<span class="block font-semibold tabular-nums">
			{formatCents(spesa.importo_cent, getLocale())}
		</span>
		<span class="block text-xs text-slate-500 dark:text-slate-400">
			{formatDay(toYmd(spesa.data), getLocale())}
		</span>
	</span>
</a>
