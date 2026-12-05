<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { getLocale, setLocale, locales } from '#lib/paraglide/runtime.js';
	import { auth } from '#lib/auth.svelte.js';
	import '#lib/theme.svelte.js';
	import AppShell from '#lib/components/AppShell.svelte';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const paginaPubblica = $derived(page.url.pathname === '/login');

	onMount(() => {
		document.documentElement.lang = getLocale();
		void auth.refresh();
	});

	// Uscita (anche da un'altra scheda o a token scaduto): torna al login
	$effect(() => {
		if (!auth.loggedIn && !paginaPubblica) void goto(resolve('/login'));
	});

	// Lingua preferita salvata sull'account
	$effect(() => {
		const lingua = auth.user?.lingua;
		if (lingua && lingua !== getLocale() && (locales as readonly string[]).includes(lingua)) {
			void setLocale(lingua);
		}
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{#if paginaPubblica}
	{@render children()}
{:else if auth.loggedIn}
	<AppShell>{@render children()}</AppShell>
{/if}
