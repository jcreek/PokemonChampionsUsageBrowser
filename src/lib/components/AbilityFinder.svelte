<script lang="ts">
	import { ArrowLeft } from '@lucide/svelte';
	import type { ResolvedPathname } from '$app/types';
	import { browseParam, updateBrowse } from '$lib/browse-state';
	import type { PokemonRecord } from '$lib/types';
	import { buildAbilityIndex } from '$lib/ability';
	import { TYPES } from '$lib/type-chart';
	import TypeBadge from './TypeBadge.svelte';
	import { SPRITE_FALLBACK, useSpriteFallback } from '$lib/sprite-fallback';

	let {
		pokemon,
		pokemonHref
	}: {
		pokemon: PokemonRecord[];
		pokemonHref: (pokemon: PokemonRecord) => ResolvedPathname;
	} = $props();

	const selection = browseParam('ability');
	const query = browseParam('q');
	const pokemonTypeFilter = browseParam('pokemonType', '', TYPES);
	const sortOptions = [
		['name', 'Name A–Z', 'Name Z–A'],
		['holders', 'Fewest Pokémon first', 'Most Pokémon first']
	] as const;
	type SortKey = (typeof sortOptions)[number][0];
	const order = browseParam(
		'sort',
		'name',
		sortOptions.flatMap(([key]) => [key, key + '-desc'])
	);
	let sortKey = $derived(order.value.replace(/-desc$/, '') as SortKey);
	let sortDir = $derived(order.value.endsWith('-desc') ? 'desc' : 'asc');

	function select(name: string) {
		updateBrowse({ ability: name, pokemonType: '' }, true);
	}

	// Every ability at least one roster Pokémon has (in its base or a Mega form),
	// decorated with a description and holder count.
	let abilityIndex = $derived(buildAbilityIndex(pokemon));

	const sortComparators: Record<
		SortKey,
		(a: (typeof abilityIndex)[number], b: (typeof abilityIndex)[number]) => number
	> = {
		name: (a, b) => a.name.localeCompare(b.name),
		holders: (a, b) => a.holders.length - b.holders.length
	};

	let filteredAbilities = $derived.by(() => {
		const needle = query.value.toLowerCase().trim();
		const compare = sortComparators[sortKey];
		const direction = sortDir === 'asc' ? 1 : -1;
		return abilityIndex
			.filter(
				(ability) =>
					!needle ||
					ability.name.toLowerCase().includes(needle) ||
					ability.description.toLowerCase().includes(needle)
			)
			.sort((a, b) => {
				const primary = compare(a, b) * direction;
				// Break ties (e.g. equal holder count) by name so the order stays stable.
				return primary !== 0 ? primary : a.name.localeCompare(b.name);
			});
	});

	let selectedAbility = $derived(
		abilityIndex.some((entry) => entry.name === selection.value) ? selection.value : null
	);
	let selectedAbilityEntry = $derived(
		abilityIndex.find((ability) => ability.name === selectedAbility)
	);
	let byId = $derived(new Map(pokemon.map((entry) => [entry.showdownId, entry])));
	let holderRows = $derived.by(() => {
		if (!selectedAbilityEntry) return [];
		return selectedAbilityEntry.holders
			.map((holder) => ({ holder, entry: byId.get(holder.showdownId) }))
			.filter(
				(
					row
				): row is { holder: (typeof selectedAbilityEntry.holders)[number]; entry: PokemonRecord } =>
					Boolean(row.entry)
			)
			.filter(
				(row) =>
					!pokemonTypeFilter.value ||
					row.entry.types.some((type) => type === pokemonTypeFilter.value)
			)
			.sort((a, b) => a.entry.name.localeCompare(b.entry.name));
	});

	// Drilling into an ability's detail (or back out of it) unmounts the button that was
	// clicked, which otherwise drops keyboard focus to <body> — move it to the next view's
	// first control instead (matches the same fix in MoveFinder — see M9 in the review).
	let searchInputEl: HTMLInputElement | undefined = $state();
	let backButtonEl: HTMLButtonElement | undefined = $state();
	let hasMounted = false;
	$effect(() => {
		void selectedAbility;
		if (!hasMounted) {
			hasMounted = true;
			return;
		}
		if (selectedAbility) backButtonEl?.focus();
		else searchInputEl?.focus();
	});
</script>

<header class="page-intro">
	<h1>Abilities</h1>
	<p>Browse ability effects and see which eligible Pokémon have them.</p>
</header>

{#if !selectedAbility}
	<div class="browse-controls">
		<label
			>Search abilities by name or effect<input
				type="search"
				bind:this={searchInputEl}
				bind:value={query.value}
			/></label
		>
		<label
			>Sort by<select aria-label="Sort abilities by" bind:value={order.value}>
				{#each sortOptions as [key, ascending, descending]}
					<option value={key}>{ascending}</option>
					<option value={key + '-desc'}>{descending}</option>
				{/each}
			</select></label
		>
		{#if query.value}
			<button
				type="button"
				onclick={() => {
					updateBrowse({ q: '' });
					searchInputEl?.focus();
				}}>Clear filters</button
			>
		{/if}
	</div>
	<p class="results-count" role="status">{filteredAbilities.length} abilities</p>

	{#if filteredAbilities.length}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to horizontal scrolling.) -->
		<div class="lookup-table" role="region" aria-label="Ability results" tabindex="0">
			<table aria-label="Available abilities">
				<thead
					><tr
						><th scope="col">Ability</th><th scope="col">Effect</th><th scope="col">Pokémon</th></tr
					></thead
				>
				<tbody>
					{#each filteredAbilities as ability (ability.name)}
						<tr>
							<td
								><button type="button" class="lookup-entry" onclick={() => select(ability.name)}
									>{ability.name}</button
								></td
							>
							<td class="lookup-effect">{ability.description}</td>
							<td class="lookup-number">{ability.holders.length}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<ul class="ability-list">
			{#each filteredAbilities as ability (ability.name)}
				<li>
					<button class="ability-row" onclick={() => select(ability.name)}>
						<span class="ability-name">{ability.name}</span>
						<span class="ability-description">{ability.description}</span>
						<span class="ability-holders">{ability.holders.length} Pokémon</span>
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty-copy">No abilities match this search.</p>
	{/if}
{:else if selectedAbilityEntry}
	<div class="ability-detail-header">
		<button bind:this={backButtonEl} class="back-button" onclick={() => select('')}
			><ArrowLeft size={16} /> Back to abilities</button
		>
		<div class="ability-detail-title">
			<h2>{selectedAbilityEntry.name}</h2>
		</div>
		<p class="ability-detail-description">{selectedAbilityEntry.description}</p>
	</div>

	<div class="browse-controls">
		<label
			>Pokémon type<select bind:value={pokemonTypeFilter.value} aria-label="Filter by Pokémon type"
				><option value="">All types</option>{#each TYPES as type}<option value={type}>{type}</option
					>{/each}</select
			></label
		>
	</div>

	<div class="results-meta" role="status">
		<p><strong>{holderRows.length}</strong> matching Pokémon</p>
	</div>

	{#if holderRows.length}
		<ul class="results">
			{#each holderRows as { holder, entry } (`${entry.showdownId}:${holder.megaFormName ?? 'base'}`)}
				<li>
					<a class="row-main" href={pokemonHref(entry)}>
						<img src={entry.sprite || SPRITE_FALLBACK} alt="" onerror={useSpriteFallback} />
						<span>
							<b
								>{entry.name}{#if holder.megaFormName}<small class="mega-tag"
										>{holder.megaFormName}</small
									>{/if}</b
							>
							<span class="types">
								{#each entry.types as type}<TypeBadge {type} compact />{/each}
							</span>
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty-copy">No Pokémon match this type filter.</p>
	{/if}
{/if}

<style>
	.page-intro {
		margin-bottom: 1.5rem;
	}
	.results-meta {
		margin: 0 0 0.75rem;
		color: var(--muted);
		font-size: 0.65rem;
	}
	.results-meta p {
		margin: 0;
	}
	.ability-list {
		list-style: none;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.4rem;
		margin: 0;
		padding: 0;
	}
	.ability-list li {
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--paper);
		box-shadow: var(--shadow);
	}
	.ability-row {
		display: flex;
		width: 100%;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.55rem 0.75rem;
		border: 0;
		background: transparent;
		border-radius: inherit;
		padding: 0.75rem 0.9rem;
		text-align: left;
		color: var(--ink);
		cursor: pointer;
	}
	.ability-row:hover {
		background: var(--accent-soft);
	}
	.ability-name {
		flex: 0 0 auto;
		min-width: min(100%, 8rem);
		max-width: 100%;
		overflow-wrap: anywhere;
		font-size: 0.95rem;
		font-weight: 700;
	}
	.ability-description {
		flex: 1 1 16rem;
		max-width: 100%;
		overflow-wrap: anywhere;
		min-width: 0;
		font-size: 0.82rem;
		color: var(--muted);
		line-height: 1.4;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ability-holders {
		flex: 0 0 auto;
		margin-left: auto;
		font-size: 0.72rem;
		font-weight: 700;
		color: var(--muted);
	}
	.ability-detail-header {
		display: grid;
		gap: 0.6rem;
		margin-bottom: 1rem;
	}
	.back-button {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		align-self: start;
		border: 1px solid var(--line);
		border-radius: 0.65rem;
		padding: 0.45rem 0.7rem;
		background: var(--paper);
		font: inherit;
		font-size: 0.68rem;
		font-weight: 800;
		color: var(--ink);
		cursor: pointer;
	}
	.ability-detail-title {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.ability-detail-title h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.5rem;
		letter-spacing: -0.02em;
	}
	.ability-detail-description {
		margin: 0;
		max-width: 45rem;
		color: var(--muted);
		font-size: 0.75rem;
		line-height: 1.5;
	}
	.results {
		overflow-wrap: anywhere;
		list-style: none;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.4rem;
		margin: 0;
		padding: 0;
	}
	.results li {
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--paper);
		box-shadow: var(--shadow);
	}
	.row-main {
		text-decoration: none;
		display: grid;
		grid-template-columns: 2.4rem 1fr;
		align-items: center;
		gap: 0.65rem;
		border: 0;
		background: transparent;
		padding: 0.5rem 0.6rem;
		text-align: left;
		color: var(--ink);
		cursor: pointer;
	}
	.row-main img {
		width: 2.4rem;
		height: 2.4rem;
		object-fit: contain;
	}
	.row-main span {
		min-width: 0;
		display: grid;
		gap: 0.2rem;
	}
	.row-main b {
		display: flex;
		align-items: baseline;
		gap: 0.4rem;
		font-size: 0.78rem;
	}
	.mega-tag {
		font-size: 0.58rem;
		font-weight: 800;
		color: var(--mega);
		text-transform: uppercase;
		letter-spacing: 0.03em;
	}
	.row-main .types {
		display: flex;
		gap: 0.25rem;
	}
	.empty-copy {
		margin: 0;
		color: var(--muted);
		font-size: 0.75rem;
	}
	@media (max-width: 650px) {
		.ability-row {
			flex-direction: column;
			align-items: flex-start;
		}
		.ability-description {
			white-space: normal;
		}
		.ability-holders {
			margin-left: 0;
		}
	}
	@media (min-width: 740px) {
		.ability-list {
			display: none;
		}
	}
</style>
