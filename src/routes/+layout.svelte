<script lang="ts">
	import './global.css';
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import { base, resolve } from '$app/paths';
	import { withFormat } from '$lib/links';
	import { page } from '$app/state';
	import { Database, ChartNoAxesColumnIncreasing, AlertCircle, ExternalLink } from '@lucide/svelte';
	import manifestJson from '$lib/data/current-regulation.json';
	import type { BattleFormat, RegulationManifest } from '$lib/types';
	import { regulationIsActive } from '$lib/regulation';

	let { children } = $props();
	const manifest = manifestJson as RegulationManifest;

	// `url.searchParams` can't be touched while a page is being prerendered (its output
	// has to be the same for every query string) — the root route has no `ssr = false`
	// of its own, so it's the one page in this app actually prerendered server-side.
	// `browser` short-circuits before the getter runs during that build-time render.
	let format = $derived<BattleFormat>(
		browser && page.url.searchParams.get('format') === 'Singles' ? 'Singles' : 'Doubles'
	);
	// This is a static build — there's no server to ask "is the regulation active
	// right now", so the client clock is authoritative, recomputed on mount and
	// whenever the tab regains focus (in case it's been open across a boundary).
	let active = $state(regulationIsActive(manifest));
	let generatedAt = $state<Date | null>(null);
	let freshnessChecked = $state(false);
	let ready = $state(false);
	let dataStale = $state(false);

	function setFormat(next: BattleFormat) {
		if (!browser) return;
		const url = new URL(window.location.href);
		url.searchParams.set('format', next);
		window.location.href = url.toString();
	}

	function refreshRegulationStatus() {
		active = regulationIsActive(manifest);
	}

	async function refreshFreshness() {
		try {
			const response = await fetch(`${base}/api/pokemon/${format}.json`);
			if (!response.ok) return;
			const result = await response.json();
			const timestamp = Date.parse(result.generatedAt);
			if (Number.isFinite(timestamp)) generatedAt = new Date(timestamp);
			dataStale = result.stale;
		} catch {
			// The timestamp is optional when the roster cannot be fetched.
		} finally {
			freshnessChecked = true;
		}
	}

	onMount(() => {
		ready = true;
		refreshRegulationStatus();
		refreshFreshness();
		window.addEventListener('focus', refreshRegulationStatus);
		return () => window.removeEventListener('focus', refreshRegulationStatus);
	});
</script>

<svelte:head>
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		href="https://fonts.googleapis.com/css2?family=Geist:wght@400..700&family=Geist+Mono:wght@400..500&display=swap"
		rel="stylesheet"
	/>
</svelte:head>

<a class="skip-link" href="#main-content">Skip to content</a>

<div class="app-shell">
	<header class="topbar">
		<a
			class="brand"
			href={withFormat(resolve('/'), format)}
			aria-label="Champions Usage Browser home"
			><span><ChartNoAxesColumnIncreasing size={17} aria-hidden="true" /></span>
			<div><strong>Champions</strong>&nbsp;<small>Usage Browser</small></div></a
		>
		<div class="header-controls">
			<label class="format-control"
				><span>Format</span><select
					aria-label="Format"
					disabled={!ready}
					value={format}
					onchange={(event) => setFormat(event.currentTarget.value as BattleFormat)}
					><option>Doubles</option><option>Singles</option></select
				></label
			>
			<a
				class:inactive={!active}
				class="regulation-pill"
				href={manifest.sources.notice}
				target="_blank"
				rel="external noreferrer"
				aria-label={`${active ? 'Current regulation' : 'Review required'} ${manifest.id} (opens in a new tab)`}
				><i></i><span
					><small>{active ? 'Current regulation' : 'Review required'}</small>&nbsp;<b
						>{manifest.id}</b
					></span
				><ExternalLink size={12} /></a
			>
		</div>
		<nav class="primary-nav" aria-label="Primary navigation">
			<a
				class:active={page.url.pathname === `${base}/`}
				aria-current={page.url.pathname === `${base}/` ? 'page' : undefined}
				href={withFormat(resolve('/'), format)}>Pokémon</a
			>
			<a
				class:active={page.url.pathname === `${base}/moves`}
				aria-current={page.url.pathname === `${base}/moves` ? 'page' : undefined}
				href={withFormat(resolve('/moves'), format)}>Moves</a
			>
			<a
				class:active={page.url.pathname === `${base}/abilities`}
				aria-current={page.url.pathname === `${base}/abilities` ? 'page' : undefined}
				href={withFormat(resolve('/abilities'), format)}>Abilities</a
			>
		</nav>
	</header>

	{#if !active}<div class="regulation-lock">
			<AlertCircle size={18} />
			<p>
				<strong>Current regulation window ended.</strong> The reviewed {manifest.id} manifest expired
				on {new Date(manifest.endsAt).toLocaleDateString()}. Usage data may reflect a regulation
				that hasn't been reviewed yet — treat rankings accordingly.
			</p>
		</div>{/if}

	<div class="freshness-bar">
		<div class="freshness">
			<Database size={16} /><span
				><small>{dataStale ? 'Showing cached data' : 'Battle data refreshed'}</small><b
					>{generatedAt
						? generatedAt.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
						: freshnessChecked
							? 'Timestamp unavailable'
							: 'Checking source…'}</b
				></span
			>
		</div>
	</div>

	<main id="main-content" tabindex="-1">
		{@render children()}
	</main>

	<footer class="site-footer">
		<p>
			Unofficial community tool. Not affiliated with or endorsed by The Pokémon Company, Nintendo,
			Game Freak or Creatures. For building and validating a legal team, see
			<a href="https://play.pokemonshowdown.com/teambuilder" target="_blank" rel="noreferrer"
				>Pokémon Showdown's Champions teambuilder</a
			>.
		</p>
		<p>
			Battle data provided by <a
				href="https://championsbattledata.com/"
				target="_blank"
				rel="noreferrer">Pokémon Champions Battle Data</a
			>.
		</p>
	</footer>
</div>

<style>
	.skip-link {
		position: absolute;
		top: 0;
		transform: translateY(-110%);
		left: 1rem;
		z-index: 50;
		padding: 0.6rem 1rem;
		border-radius: 0.5rem;
		background: var(--ink);
		color: var(--surface);
		font-weight: 800;
		font-size: 0.75rem;
		text-decoration: none;
		max-width: calc(100% - 2rem);
	}
	.skip-link:focus {
		transform: translateY(0);
	}
	main:focus-visible {
		outline: none;
	}
	main {
		scroll-margin-top: 6rem;
		width: min(83rem, 100%);
		margin: 0 auto;
		padding: 1.25rem clamp(1rem, 2.5vw, 2rem) 2rem;
	}
	.app-shell {
		min-height: 100vh;
	}
	.topbar {
		position: sticky;
		top: 0;
		z-index: 20;
		min-height: 4.4rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem clamp(0.65rem, 2vw, 1.5rem);
		padding-block: 0.5rem;
		padding-inline: max(clamp(1rem, 2.5vw, 2rem), calc((100% - 79rem) / 2));
		align-items: center;
		border-bottom: 1px solid var(--soft);
		background: var(--paper);
		color: var(--ink);
	}
	.topbar :global(:focus-visible) {
		outline-color: var(--accent-deep);
	}
	.brand {
		margin-inline-end: auto;
		display: flex;
		align-items: center;
		gap: 0.65rem;
		max-width: 100%;
		color: var(--ink);
		text-decoration: none;
	}
	.brand > span {
		flex: none;
		width: 1.95rem;
		height: 1.95rem;
		border-radius: 0.65rem;
		display: grid;
		place-items: center;
		background: #182520;
		color: #7fe0b8;
	}
	.brand strong,
	.brand small {
		white-space: nowrap;
	}
	.brand strong {
		font-family: var(--font-display);
		font-size: 1rem;
		line-height: 1;
	}
	.brand small {
		font-size: 0.88rem;
		color: var(--muted);
	}
	.header-controls {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: 0.8rem;
	}
	.primary-nav {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: 0.25rem;
	}
	.primary-nav a {
		border: 0;
		background: transparent;
		color: var(--muted);
		font-size: 0.875rem;
		font-weight: 650;
		padding: 0.5rem 0.75rem;
		border-radius: 0.55rem;
		text-decoration: none;
	}
	.primary-nav a:hover,
	.primary-nav a.active {
		color: var(--accent-deep);
		background: var(--soft);
	}
	.format-control {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.45rem;
		border: 1px solid var(--control-line);
		border-radius: 0.65rem;
		padding: 0.45rem 0.6rem;
		background: var(--paper);
	}
	.format-control > span {
		font-size: 0.64rem;
		text-transform: uppercase;
		color: var(--muted);
		font-weight: 650;
	}
	.format-control select {
		border: 0;
		background: transparent;
		padding-right: 0.2rem;
		font: inherit;
		font-size: 0.72rem;
		font-weight: 650;
		color: var(--ink);
	}
	.regulation-pill {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		text-decoration: none;
		color: var(--ink);
	}
	.regulation-pill > i {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: var(--accent-deep);
		box-shadow: 0 0 0 3px var(--success-soft);
	}
	.regulation-pill.inactive > i {
		background: var(--danger);
		box-shadow: 0 0 0 3px var(--danger-soft);
	}
	.regulation-pill small,
	.regulation-pill b {
		display: block;
	}
	.regulation-pill small {
		font-size: 0.61rem;
		color: var(--muted);
	}
	.regulation-pill b {
		font-size: 0.72rem;
	}
	.regulation-pill :global(svg) {
		color: var(--muted);
	}
	.regulation-lock {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.7rem;
		padding: 0.75rem 1rem;
		background: var(--danger-soft);
		border-bottom: 1px solid color-mix(in srgb, var(--danger) 25%, transparent);
		color: var(--danger);
	}
	.regulation-lock p {
		margin: 0;
		font-size: 0.72rem;
	}
	.freshness-bar {
		display: flex;
		justify-content: flex-end;
		width: min(83rem, 100%);
		margin-inline: auto;
		padding: 0.8rem clamp(1rem, 2.5vw, 2rem) 0;
	}
	.freshness {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: var(--muted);
		background: var(--paper);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		padding: 0.4rem 0.65rem;
	}
	.freshness :global(svg) {
		color: var(--accent);
	}
	.freshness span {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.15rem 0.45rem;
	}
	.freshness small {
		font-size: 0.72rem;
		color: var(--muted);
	}
	.freshness b {
		font-size: 0.72rem;
	}
	.site-footer {
		width: min(83rem, 100%);
		margin: 1.5rem auto 0;
		padding: 1.2rem clamp(1rem, 3vw, 2.5rem);
		border-top: 1px solid var(--line);
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		color: var(--muted);
		font-size: 0.75rem;
	}
	.site-footer p {
		margin: 0;
	}
	.site-footer a {
		color: var(--accent-deep);
	}
	@media (max-width: 900px) {
		.topbar {
			position: static;
			min-height: auto;
		}
		.primary-nav {
			width: 100%;
			justify-content: center;
		}
		main {
			scroll-margin-top: 1rem;
		}
	}
	@media (max-width: 650px) {
		.topbar {
			padding: 0.5rem 1rem;
		}
		.brand small,
		.format-control > span,
		.regulation-pill small {
			display: none;
		}
		.format-control {
			padding: 0.4rem;
		}
		.freshness-bar {
			justify-content: flex-start;
			padding-top: 0.6rem;
		}
		.site-footer {
			display: grid;
		}
	}
</style>
