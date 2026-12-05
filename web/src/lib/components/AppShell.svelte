<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import Logo from './Logo.svelte';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import ChartPie from '@lucide/svelte/icons/chart-pie';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import Settings from '@lucide/svelte/icons/settings';
	import Plus from '@lucide/svelte/icons/plus';

	let { children }: { children: Snippet } = $props();

	const voci: {
		href: '/' | '/riepiloghi' | '/analisi' | '/impostazioni';
		label: () => string;
		icon: typeof ReceiptText;
	}[] = [
		{ href: '/', label: m.nav_expenses, icon: ReceiptText },
		{ href: '/riepiloghi', label: m.nav_summaries, icon: ChartPie },
		{ href: '/analisi', label: m.nav_analysis, icon: SlidersHorizontal },
		{ href: '/impostazioni', label: m.nav_settings, icon: Settings }
	];

	const attiva = (href: string) =>
		href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);
</script>

<div class="min-h-dvh md:flex">
	<!-- Barra laterale (PC e tablet) -->
	<aside
		class="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-slate-200 bg-white px-4 py-6 md:flex dark:border-slate-800 dark:bg-slate-900"
	>
		<a href={resolve('/')} class="mb-8 flex items-center gap-3 px-2">
			<Logo size={36} />
			<span class="text-lg font-semibold tracking-tight">{m.app_title()}</span>
		</a>
		<a href={resolve('/spese/nuova')} class="mb-6 btn-primary">
			<Plus class="size-4" />{m.nav_new_expense()}
		</a>
		<nav class="flex flex-col gap-1">
			{#each voci as voce (voce.href)}
				<a
					href={resolve(voce.href)}
					aria-current={attiva(voce.href) ? 'page' : undefined}
					class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 aria-[current=page]:bg-brand-50 aria-[current=page]:text-brand-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:aria-[current=page]:bg-brand-900/40 dark:aria-[current=page]:text-brand-200"
				>
					<voce.icon class="size-5" />{voce.label()}
				</a>
			{/each}
		</nav>
	</aside>

	<!-- Contenuto -->
	<main
		class="mx-auto w-full max-w-5xl flex-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 md:px-8 md:py-8"
	>
		{@render children()}
	</main>

	<!-- Barra in basso (telefono) -->
	<nav
		class="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-900/90"
	>
		<div class="grid grid-cols-5 items-end">
			{#each voci.slice(0, 2) as voce (voce.href)}
				{@render vocePhone(voce)}
			{/each}
			<div class="flex justify-center">
				<a
					href={resolve('/spese/nuova')}
					aria-label={m.nav_new_expense()}
					class="-mt-6 mb-2 flex size-14 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg shadow-brand-900/20 active:bg-brand-700"
				>
					<Plus class="size-7" />
				</a>
			</div>
			{#each voci.slice(2) as voce (voce.href)}
				{@render vocePhone(voce)}
			{/each}
		</div>
	</nav>
</div>

{#snippet vocePhone(voce: (typeof voci)[number])}
	<a
		href={resolve(voce.href)}
		aria-current={attiva(voce.href) ? 'page' : undefined}
		class="flex flex-col items-center gap-1 py-2 text-[11px] font-medium text-slate-500 aria-[current=page]:text-brand-600 dark:text-slate-400 dark:aria-[current=page]:text-brand-300"
	>
		<voce.icon class="size-6" />{voce.label()}
	</a>
{/snippet}
