<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, setLocale, locales } from '#lib/paraglide/runtime.js';
	import { auth } from '#lib/auth.svelte.js';
	import { pb } from '#lib/pb.js';
	import { theme, type Tema } from '#lib/theme.svelte.js';
	import { aggiornaProfilo, nomeUtente } from '#lib/data.js';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Users from '@lucide/svelte/icons/users';
	import Tags from '@lucide/svelte/icons/tags';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let nome = $state(auth.user?.name ?? '');
	let salvato = $state('');

	async function salvaProfilo(campo: 'name' | 'persona', valore: string) {
		if (!auth.user) return;
		try {
			await aggiornaProfilo(auth.user.id, { [campo]: valore });
			salvato = campo;
			setTimeout(() => (salvato = ''), 2000);
		} catch {
			salvato = '';
		}
	}

	const nomiLingue: Record<string, string> = {
		it: 'Italiano',
		en: 'English',
		es: 'Español',
		fr: 'Français'
	};
	const temi: { value: Tema; label: () => string }[] = [
		{ value: 'light', label: m.theme_light },
		{ value: 'dark', label: m.theme_dark },
		{ value: 'system', label: m.theme_system }
	];

	async function cambiaLingua(lingua: (typeof locales)[number]) {
		if (auth.user) {
			try {
				await pb.collection('users').update(auth.user.id, { lingua });
			} catch {
				/* la preferenza resta comunque sul dispositivo */
			}
		}
		void setLocale(lingua);
	}
</script>

<svelte:head><title>{m.nav_settings()} · {m.app_title()}</title></svelte:head>

<h1 class="mb-6 text-2xl font-semibold tracking-tight">{m.nav_settings()}</h1>

<div class="space-y-4">
	<section class="card p-5">
		<h2 class="mb-3 font-semibold">{m.settings_language()}</h2>
		<div class="segmented flex-wrap">
			{#each locales as lingua (lingua)}
				<button
					type="button"
					aria-pressed={getLocale() === lingua}
					onclick={() => cambiaLingua(lingua)}
				>
					{nomiLingue[lingua]}
				</button>
			{/each}
		</div>
	</section>

	<section class="card p-5">
		<h2 class="mb-3 font-semibold">{m.settings_theme()}</h2>
		<div class="segmented">
			{#each temi as t (t.value)}
				<button
					type="button"
					aria-pressed={theme.value === t.value}
					onclick={() => theme.set(t.value)}
				>
					{t.label()}
				</button>
			{/each}
		</div>
	</section>

	<section class="card p-5">
		<h2 class="mb-1 flex items-center gap-2 font-semibold">
			<Users class="size-5 text-brand-600 dark:text-brand-400" />{m.settings_family()}
		</h2>
		<p class="mb-4 text-sm text-slate-500 dark:text-slate-400">{m.family_text()}</p>
		<div class="grid gap-4 sm:grid-cols-2">
			<div>
				<label class="label" for="nome">{m.settings_your_name()}</label>
				<input
					id="nome"
					class="input"
					autocomplete="given-name"
					maxlength="255"
					bind:value={nome}
					onchange={() => salvaProfilo('name', nome.trim())}
				/>
				{#if salvato === 'name'}<p class="mt-1 text-sm text-brand-700 dark:text-brand-400">
						{m.saved()}
					</p>{/if}
			</div>
			<div>
				<label class="label" for="persona">{m.settings_who_are_you()}</label>
				<select
					id="persona"
					class="input"
					value={auth.user?.persona ?? ''}
					onchange={(e) => salvaProfilo('persona', e.currentTarget.value)}
				>
					<option value="">{m.none_option()}</option>
					{#each data.persone as p (p.id)}
						<option value={p.id}>{p.nome}</option>
					{/each}
				</select>
				<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
					{salvato === 'persona' ? m.saved() : m.settings_who_hint()}
				</p>
			</div>
		</div>
		<h3 class="mt-5 mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
			{m.family_accounts()}
		</h3>
		<ul
			class="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
		>
			{#each data.account as u (u.id)}
				{@const p = data.persone.find((x) => x.id === u.persona)}
				<li class="flex items-center justify-between gap-3 px-3 py-2 text-sm">
					<span class="font-medium">
						{u.id === auth.user?.id ? nomeUtente(auth.user) : nomeUtente(u)}
						{#if u.id === auth.user?.id}<span class="text-slate-500">({m.you()})</span>{/if}
					</span>
					{#if p}
						<span class="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
							<span class="size-2.5 rounded-full" style:background-color={p.colore}></span>{p.nome}
						</span>
					{/if}
				</li>
			{/each}
		</ul>
		<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">{m.family_add_hint()}</p>
	</section>

	<a
		href={resolve('/impostazioni/anagrafiche')}
		class="flex items-center gap-3 card p-5 transition hover:border-brand-300 dark:hover:border-brand-800"
	>
		<Tags class="size-5 shrink-0 text-brand-600 dark:text-brand-400" />
		<span class="min-w-0 flex-1">
			<span class="block font-semibold">{m.registry_title()}</span>
			<span class="block text-sm text-slate-500 dark:text-slate-400">{m.registry_link_text()}</span>
		</span>
		<ChevronRight class="size-5 shrink-0 text-slate-400" />
	</a>

	<section class="flex flex-wrap items-center justify-between gap-3 card p-5">
		<div>
			<h2 class="font-semibold">{m.settings_account()}</h2>
			<p class="text-sm text-slate-500 dark:text-slate-400">
				{m.signed_in_as({ email: auth.user?.email ?? '' })}
			</p>
		</div>
		<button type="button" class="btn-secondary" onclick={() => auth.logout()}>
			<LogOut class="size-4" />{m.logout()}
		</button>
	</section>
</div>
