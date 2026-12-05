<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, setLocale, locales } from '#lib/paraglide/runtime.js';
	import { auth } from '#lib/auth.svelte.js';
	import { pb } from '#lib/pb.js';
	import { theme, type Tema } from '#lib/theme.svelte.js';
	import LogOut from '@lucide/svelte/icons/log-out';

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
