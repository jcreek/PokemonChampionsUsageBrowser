<script lang="ts">
	import { page } from '$app/state';
	import { browseParam, profileFrom, updateBrowse } from '$lib/browse-state';
	import { base, resolve } from '$app/paths';
	import { withFormat } from '$lib/links';
	import { browser } from '$app/environment';
	import { Search, RefreshCw, AlertCircle, ArrowUpDown, ArrowDown, ArrowUp } from '@lucide/svelte';
	import manifestJson from '$lib/data/current-regulation.json';
	import type { BattleFormat, PokemonRecord, RegulationManifest } from '$lib/types';
	import { TYPES } from '$lib/type-chart';
	import { SPRITE_FALLBACK, useSpriteFallback } from '$lib/sprite-fallback';
	import TypeBadge from '$lib/components/TypeBadge.svelte';

	const manifest = manifestJson as RegulationManifest;

	type SortKey = 'position' | 'name' | 'mega' | 'topMovePct' | 'topItemPct';
	const SORT_LABELS: Record<SortKey, string> = {
		position: 'Usage position',
		name: 'Name',
		mega: 'Mega Stone usage',
		topMovePct: 'Top move share',
		topItemPct: 'Top item share'
	};
	// What each sort key's default (un-reversed) order and its reverse read as, so
	// the direction button says what it does rather than an abstract "asc/desc".
	const SORT_DIRECTION_LABELS: Record<SortKey, [string, string]> = {
		position: ['Most used first', 'Least used first'],
		name: ['A → Z', 'Z → A'],
		mega: ['Highest first', 'Lowest first'],
		topMovePct: ['Highest first', 'Lowest first'],
		topItemPct: ['Highest first', 'Lowest first']
	};

	/** The value each key sorts on, oriented so smaller comes first by default; null = no data. */
	function sortValue(entry: PokemonRecord, key: Exclude<SortKey, 'name'>): number | null {
		if (key === 'position') return entry.usage.position ?? null;
		if (key === 'mega')
			return entry.usage.megaStoneUsage == null ? null : -entry.usage.megaStoneUsage;
		if (key === 'topMovePct')
			return entry.usage.topMovePct == null ? null : -entry.usage.topMovePct;
		return entry.usage.topItemPct == null ? null : -entry.usage.topItemPct;
	}

	// See src/routes/+layout.svelte for why this is guarded — this route has no
	// `ssr = false` of its own, so it's actually prerendered server-side.
	let format = $derived<BattleFormat>(
		browser && page.url.searchParams.get('format') === 'Singles' ? 'Singles' : 'Doubles'
	);
	let pokemon = $state<PokemonRecord[]>([]);
	let loading = $state(true);
	let loadError = $state('');
	const query = browseParam('q');
	let searchInput = $state<HTMLInputElement>();
	const mega = browseParam('mega', '', ['1']);
	const typeFilter = browseParam('type', '', TYPES);
	const sortKeys = Object.keys(SORT_LABELS) as SortKey[];
	const order = browseParam(
		'sort',
		'position',
		sortKeys.flatMap((key) => [key, key + '-reverse'])
	);
	let sort = $derived(order.value.replace(/-reverse$/, '') as SortKey);
	let reversed = $derived(order.value.endsWith('-reverse'));

	function clearFilters() {
		updateBrowse({ q: '', mega: '', type: '' });
		searchInput?.focus();
	}

	function sortBy(key: SortKey) {
		order.value = key === sort && !reversed ? key + '-reverse' : key;
	}

	let filteredPokemon = $derived.by(() => {
		const needle = query.value.toLowerCase().trim();
		return pokemon
			.filter((entry) => !mega.value || entry.megaForms.length > 0)
			.filter((entry) => !typeFilter.value || entry.types.some((type) => type === typeFilter.value))
			.filter((entry) => !needle || entry.name.toLowerCase().includes(needle))
			.sort((a, b) => {
				const direction = reversed ? -1 : 1;
				if (sort === 'name') return a.name.localeCompare(b.name) * direction;
				const av = sortValue(a, sort);
				const bv = sortValue(b, sort);
				// Pokémon with no data for this key stay at the bottom whichever way the
				// list runs, so reversing doesn't bury the real values under blanks.
				if (av === null || bv === null) {
					if (av !== bv) return av === null ? 1 : -1;
				} else if (av !== bv) {
					return (av - bv) * direction;
				}
				return (
					(a.usage.position ?? 9999) - (b.usage.position ?? 9999) || a.name.localeCompare(b.name)
				);
			});
	});

	async function loadPokemon(requestedFormat: BattleFormat) {
		loading = true;
		loadError = '';
		try {
			const response = await fetch(`${base}/api/pokemon/${requestedFormat}.json`);
			if (!response.ok) throw new Error('The community battle-data service did not respond.');
			const result = await response.json();
			if (format !== requestedFormat) return;
			pokemon = result.pokemon;
		} catch (err) {
			// A request for a format the user has since switched away from can fail after the
			// current format already loaded successfully — don't let that stale failure blank
			// a page that's actually fine.
			if (format !== requestedFormat) return;
			loadError = err instanceof Error ? err.message : 'Battle data is unavailable.';
		} finally {
			if (format === requestedFormat) loading = false;
		}
	}

	// Loading the roster only ever depends on `format`.
	$effect(() => {
		loadPokemon(format);
	});

	function spreadLabel(entry: PokemonRecord) {
		const s = entry.usage.topSpread;
		if (!s) return null;
		const parts = [
			['HP', s.hp],
			['Atk', s.attack],
			['Def', s.defense],
			['SpA', s.spAttack],
			['SpD', s.spDefense],
			['Spe', s.speed]
		].filter(([, value]) => Number(value) > 0);
		return parts.length ? parts.map(([label, value]) => `${value} ${label}`).join(' / ') : null;
	}

	// The bulk index only carries a usage percentage for a Pokémon's single most-used held
	// item, so the Mega Stone's own percentage is only known when the stone happens to be
	// that top item. When it's used but ranked lower, say so by rank rather than rendering
	// the same "—" a Pokémon whose stone was never observed at all would get.
	function megaStoneLabel(entry: PokemonRecord): string {
		if (!entry.megaForms.length) return 'n/a';
		if (entry.usage.megaStoneUsage !== null) return `${entry.usage.megaStoneUsage.toFixed(1)}%`;
		if (entry.usage.megaStoneRank !== null) return `Ranked #${entry.usage.megaStoneRank}`;
		return 'Not observed';
	}

	function pokemonHref(entry: PokemonRecord) {
		return profileFrom(
			withFormat(resolve('/pokemon/[showdownId]', { showdownId: entry.showdownId }), format)
		);
	}
</script>

<svelte:head
	><title>Champions Usage Browser</title><meta
		name="description"
		content="Explore current Pokémon Champions usage data — top moves, items, abilities, natures, spreads and teammates by format."
	/></svelte:head
>

{#if loading}
	<div class="state-card">
		<RefreshCw class="spin" size={24} />
		<h2>Loading the current field</h2>
		<p>Checking {manifest.id} eligibility against the latest {format} snapshot.</p>
	</div>
{:else if loadError}
	<div class="state-card error">
		<AlertCircle size={24} />
		<h2>Battle data is unavailable</h2>
		<p>{loadError}</p>
		<button onclick={() => loadPokemon(format)}>Try again</button>
	</div>
{:else}
	<header class="page-intro">
		<h1>{format} Pokémon usage</h1>
		<p>
			Top moves, items, abilities, natures, spreads and teammates for eligible Pokémon in Regulation {manifest.id}.
		</p>
	</header>
	<div class="browse-controls">
		<label
			>Search Pokémon<span class="search-field"
				><Search size={16} aria-hidden="true" /><input
					type="search"
					bind:this={searchInput}
					bind:value={query.value}
				/></span
			></label
		>
		<label
			>Pokémon type<select bind:value={typeFilter.value}>
				<option value="">All types</option>
				{#each TYPES as type}<option value={type}>{type}</option>{/each}
			</select></label
		>
		<label class="browse-check"
			><input
				type="checkbox"
				checked={mega.value === '1'}
				onchange={(event) => (mega.value = event.currentTarget.checked ? '1' : '')}
			/> Mega available</label
		>
		<label class="mobile-results"
			>Sort by<select aria-label="Sort Pokémon" bind:value={order.value}>
				{#each sortKeys as key}
					<option value={key}>{SORT_LABELS[key]} · {SORT_DIRECTION_LABELS[key][0]}</option>
					<option value={key + '-reverse'}
						>{SORT_LABELS[key]} · {SORT_DIRECTION_LABELS[key][1]}</option
					>
				{/each}
			</select></label
		>
		{#if query.value || typeFilter.value || mega.value}
			<button type="button" onclick={clearFilters}>Clear filters</button>
		{/if}
	</div>
	<p class="results-count" role="status">{filteredPokemon.length} eligible Pokémon</p>

	{#if filteredPokemon.length === 0}
		<div class="state-card">
			<Search size={24} />
			<h2>No Pokémon match these filters</h2>
			<p>Try a different search term, type, or turn off "Mega available."</p>
		</div>
	{:else}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to horizontal scrolling.) -->
		<div class="table-scroll" role="region" aria-label="Pokémon results" tabindex="0">
			<table aria-label="Eligible Pokémon usage">
				<thead>
					<tr>
						{@render sortHeader('position', 'Usage rank', reversed ? 'descending' : 'ascending')}
						{@render sortHeader('name', 'Pokémon', reversed ? 'descending' : 'ascending')}
						<th scope="col">Types</th>
						{@render sortHeader('topMovePct', 'Top move', reversed ? 'ascending' : 'descending')}
						{@render sortHeader('topItemPct', 'Top item', reversed ? 'ascending' : 'descending')}
						<th scope="col">Top ability</th>
						<th scope="col">Top nature</th>
						<th scope="col">Top spread</th>
						<th scope="col">Top teammate</th>
						{@render sortHeader('mega', 'Mega Stone', reversed ? 'ascending' : 'descending')}
					</tr>
				</thead>
				<tbody>
					{#each filteredPokemon as entry (entry.showdownId)}
						<tr>
							<td class="position">{entry.usage.position ? `#${entry.usage.position}` : '—'}</td>
							<td>
								<a class="identity" href={pokemonHref(entry)}>
									<img
										src={entry.sprite || SPRITE_FALLBACK}
										alt=""
										loading="lazy"
										onerror={useSpriteFallback}
									/>
									<span
										>{entry.name}{#if entry.megaForms.length}<i
												class="mega-marker"
												aria-hidden="true">M</i
											>{/if}</span
									>
								</a>
							</td>
							<td
								><div class="types">
									{#each entry.types as type}<TypeBadge {type} compact />{/each}
								</div></td
							>
							<td
								>{entry.usage.topMove ?? '—'}{#if entry.usage.topMovePct !== null}
									<small>{entry.usage.topMovePct.toFixed(1)}%</small>{/if}</td
							>
							<td
								>{entry.usage.topItem ?? '—'}{#if entry.usage.topItemPct !== null}
									<small>{entry.usage.topItemPct.toFixed(1)}%</small>{/if}</td
							>
							<td
								>{entry.usage.topAbility ?? '—'}{#if entry.usage.topAbilityPct !== null}
									<small>{entry.usage.topAbilityPct.toFixed(1)}%</small>{/if}</td
							>
							<td
								>{entry.usage.topNature ?? '—'}{#if entry.usage.topNaturePct !== null}
									<small>{entry.usage.topNaturePct.toFixed(1)}%</small>{/if}</td
							>
							<td class="spread">{spreadLabel(entry) ?? '—'}</td>
							<td
								>{entry.usage.topTeammate ?? '—'}{#if entry.usage.topTeammatePct !== null}
									<small>{entry.usage.topTeammatePct.toFixed(1)}%</small>{/if}</td
							>
							<td class="mega-cell" class:known={entry.usage.megaStoneUsage !== null}
								>{megaStoneLabel(entry)}</td
							>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<ul class="mobile-results mobile-roster">
			{#each filteredPokemon as entry (entry.showdownId)}
				<li>
					<span class="position"
						>{entry.usage.position ? `#${entry.usage.position}` : 'Unranked'}</span
					>
					<a class="identity" href={pokemonHref(entry)}>
						<img
							src={entry.sprite || SPRITE_FALLBACK}
							alt=""
							loading="lazy"
							onerror={useSpriteFallback}
						/>
						{entry.name}
					</a>
					<div class="types">
						{#each entry.types as type}<TypeBadge {type} compact />{/each}
					</div>
					<dl>
						<div>
							<dt>Top move</dt>
							<dd>
								{entry.usage.topMove ?? '—'}
								{entry.usage.topMovePct === null ? '' : `${entry.usage.topMovePct.toFixed(1)}%`}
							</dd>
						</div>
						<div>
							<dt>Top item</dt>
							<dd>
								{entry.usage.topItem ?? '—'}
								{entry.usage.topItemPct === null ? '' : `${entry.usage.topItemPct.toFixed(1)}%`}
							</dd>
						</div>
						{#if sort === 'mega'}
							<div>
								<dt>Mega Stone</dt>
								<dd>{megaStoneLabel(entry)}</dd>
							</div>
						{/if}
					</dl>
				</li>
			{/each}
		</ul>
	{/if}
{/if}

{#snippet sortHeader(key: SortKey, label: string, direction: 'ascending' | 'descending')}
	<th scope="col" aria-sort={sort === key ? direction : undefined}>
		<button type="button" onclick={() => sortBy(key)}>
			{label}
			{#if sort !== key}<ArrowUpDown size={14} aria-hidden="true" />
			{:else if direction === 'ascending'}<ArrowUp size={14} aria-hidden="true" />
			{:else}<ArrowDown size={14} aria-hidden="true" />{/if}
		</button>
	</th>
{/snippet}

<style>
	thead button {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		background: transparent;
		border: 0;
		color: var(--ink);
		font: inherit;
		cursor: pointer;
		padding: 0.4rem 0;
	}
	.mobile-results {
		display: none;
	}
	.mobile-roster {
		padding: 0;
		list-style: none;
	}
	.mobile-roster li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 0.65rem 0.75rem;
		padding: 0.85rem;
		background: var(--paper);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		box-shadow: var(--shadow);
		margin-bottom: 0.55rem;
	}
	.mobile-roster .types {
		grid-column: 2;
		flex-wrap: wrap;
	}
	.mobile-roster .identity {
		flex-wrap: wrap;
		overflow-wrap: anywhere;
	}
	.mobile-roster dl {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
		padding-top: 0.55rem;
		border-top: 1px solid var(--line);
		gap: 0.5rem;
		margin: 0;
		font-size: 0.9rem;
	}
	.mobile-roster dt {
		color: var(--muted);
		font-size: 0.8rem;
	}
	.mobile-roster dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.table-scroll {
		overflow-x: auto;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--paper);
		box-shadow: var(--shadow);
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.84rem;
	}
	thead th {
		position: sticky;
		top: 0;
		z-index: 1;
		text-align: left;
		padding: 0.5rem 0.65rem;
		background: #fafbfa;
		border-bottom: 1px solid var(--line);
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.015em;
		color: var(--muted);
		white-space: nowrap;
	}
	thead th[aria-sort] {
		background: var(--accent-soft);
		box-shadow: inset 0 -2px var(--accent);
	}
	thead th[aria-sort] button,
	thead button:hover {
		color: var(--accent-deep);
	}
	tbody tr {
		border-bottom: 1px solid var(--line);
	}
	tbody tr:last-child {
		border-bottom: 0;
	}
	tbody tr:nth-child(even) {
		background: #fcfdfc;
	}
	tbody tr:hover,
	tbody tr:focus-within {
		background: var(--soft);
	}
	td {
		padding: 0.45rem 0.65rem;
		vertical-align: middle;
		white-space: nowrap;
	}
	td small {
		display: block;
		margin-top: 0.15rem;
		color: var(--muted);
		font-family: var(--font-mono);
		font-weight: 400;
	}
	.position {
		color: var(--muted);
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-weight: 650;
	}
	.identity {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: var(--accent-deep);
		text-decoration: underline;
		text-decoration-color: color-mix(in srgb, var(--accent) 40%, transparent);
		text-underline-offset: 0.16em;
		font-weight: 700;
	}
	.identity:hover {
		text-decoration-color: currentColor;
	}
	.identity img {
		width: 2.2rem;
		height: 2.2rem;
		object-fit: contain;
		padding: 0.15rem;
		border-radius: 0.55rem;
		background: var(--soft);
		flex: none;
	}
	.mega-marker {
		display: inline-flex;
		width: 0.9rem;
		height: 0.9rem;
		margin-left: 0.3rem;
		transform: rotate(45deg);
		border-radius: 0.2rem;
		background: var(--mega);
		color: white;
		font-size: 0;
		align-items: center;
		justify-content: center;
	}
	.mega-marker:before {
		content: 'M';
		font-size: 0.55rem;
		transform: rotate(-45deg);
	}
	.types {
		display: flex;
		gap: 0.25rem;
	}
	.spread {
		white-space: normal;
		min-width: 8rem;
	}
	.mega-cell.known {
		color: var(--mega);
		font-weight: 800;
	}
	.state-card {
		min-height: 24rem;
		display: grid;
		place-items: center;
		align-content: center;
		text-align: center;
		color: var(--muted);
	}
	.state-card :global(svg) {
		color: var(--accent);
	}
	.state-card h2 {
		margin: 0.7rem 0 0.2rem;
		font-family: var(--font-display);
		color: var(--ink);
	}
	.state-card p {
		margin: 0;
		font-size: 0.75rem;
	}
	.state-card button {
		margin-top: 1rem;
		border: 0;
		border-radius: 0.6rem;
		padding: 0.65rem 1rem;
		background: var(--ink);
		color: var(--surface);
		font: inherit;
		font-weight: 800;
	}
	.state-card.error :global(svg) {
		color: var(--danger);
	}
	:global(.spin) {
		animation: spin 1s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (max-width: 899px) {
		.table-scroll {
			display: none;
		}
		label.mobile-results {
			width: min(100%, 23rem);
		}
		.mobile-results {
			display: block;
		}
	}
</style>
