<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { ClientResponseError } from 'pocketbase';
	import { m } from '#lib/paraglide/messages.js';
	import { auth } from '#lib/auth.svelte.js';
	import Logo from '#lib/components/Logo.svelte';

	let email = $state('');
	let password = $state('');
	let errore = $state('');
	let invio = $state(false);

	/** Solo percorsi interni: evita redirect verso altri siti. */
	function destinazione(): string {
		const next = page.url.searchParams.get('next') ?? '';
		return next.startsWith('/') && !next.startsWith('//') ? next : resolve('/');
	}

	async function entra(event: SubmitEvent) {
		event.preventDefault();
		errore = '';
		invio = true;
		try {
			await auth.login(email.trim(), password);
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- percorso interno già validato
			await goto(destinazione(), { replaceState: true });
		} catch (e) {
			errore =
				e instanceof ClientResponseError && e.status === 0
					? m.error_server_unreachable()
					: m.login_error();
		} finally {
			invio = false;
		}
	}
</script>

<svelte:head><title>{m.login_title()} · {m.app_title()}</title></svelte:head>

<div class="flex min-h-dvh items-center justify-center p-4">
	<div class="w-full max-w-sm">
		<div class="mb-8 flex flex-col items-center gap-3 text-center">
			<Logo size={56} />
			<h1 class="text-2xl font-semibold tracking-tight">{m.app_title()}</h1>
			<p class="text-sm text-slate-500 dark:text-slate-400">{m.app_tagline()}</p>
		</div>
		<form class="space-y-4 card p-6" onsubmit={entra}>
			<h2 class="text-lg font-semibold">{m.login_title()}</h2>
			<div>
				<label class="label" for="email">{m.login_email()}</label>
				<input
					id="email"
					class="input"
					type="email"
					autocomplete="username"
					required
					bind:value={email}
				/>
			</div>
			<div>
				<label class="label" for="password">{m.login_password()}</label>
				<input
					id="password"
					class="input"
					type="password"
					autocomplete="current-password"
					required
					bind:value={password}
				/>
			</div>
			{#if errore}
				<p
					class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
					role="alert"
				>
					{errore}
				</p>
			{/if}
			<button class="btn-primary w-full" type="submit" disabled={invio}>{m.login_submit()}</button>
		</form>
	</div>
</div>
