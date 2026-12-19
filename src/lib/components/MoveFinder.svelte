<script lang="ts">
	import { ArrowLeft } from '@lucide/svelte';
	import type { ResolvedPathname } from '$app/types';
	import { browseParam, updateBrowse } from '$lib/browse-state';
	import type { PokemonRecord } from '$lib/types';
	import { buildMoveIndex, moveDetails, TYPES } from '$lib/type-chart';
	import TypeBadge from './TypeBadge.svelte';
	import { SPRITE_FALLBACK, useSpriteFallback } from '$lib/sprite-fallback';

	let {
		pokemon,
		pokemonHref
	}: {
		pokemon: PokemonRecord[];
		pokemonHref: (pokemon: PokemonRecord) => ResolvedPathname;
	} = $props();

	const selection = browseParam('move');
	const query = browseParam('q');
	const pokemonTypeFilter = browseParam('pokemonType', '', TYPES);
	const sortOptions = [
		['name', 'Name A–Z', 'Name Z–A'],
		['power', 'Lowest power first', 'Highest power first'],
		['accuracy', 'Lowest accuracy first', 'Highest accuracy first'],
		['type', 'Type A–Z', 'Type Z–A']
	] as const;
	type SortKey = (typeof sortOptions)[number][0];
	const order = browseParam(
		'sort',
		'name',
		sortOptions.flatMap(([key]) => [key, key + '-desc'])
	);
	let sortKey = $derived(order.value.replace(/-desc$/, '') as SortKey);
	let sortDir = $derived(order.value.endsWith('-desc') ? 'desc' : 'asc');
	const moveTypeFilter = browseParam('type', '', TYPES);
	const moveCategoryFilter = browseParam('category', '', ['Physical', 'Special', 'Status']);
	const spreadOnly = browseParam('spread', '', ['1']);

	function select(name: string) {
		updateBrowse({ move: name, pokemonType: '' }, true);
	}

	// Every move at least one roster Pokémon can learn, decorated with battle
	// metadata and a learner count.
	let moveIndex = $derived(buildMoveIndex(pokemon));

	const sortComparators: Record<
		SortKey,
		(a: (typeof moveIndex)[number], b: (typeof moveIndex)[number]) => number
	> = {
		name: (a, b) => a.name.localeCompare(b.name),
		power: (a, b) => a.power - b.power,
		accuracy: (a, b) => a.accuracy - b.accuracy,
		type: (a, b) => a.type.localeCompare(b.type)
	};

	let filteredMoves = $derived.by(() => {
		const needle = query.value.toLowerCase().trim();
		const compare = sortComparators[sortKey];
		const direction = sortDir === 'asc' ? 1 : -1;
		return moveIndex
			.filter((move) => !moveTypeFilter.value || move.type === moveTypeFilter.value)
			.filter((move) => !moveCategoryFilter.value || move.category === moveCategoryFilter.value)
			.filter((move) => !spreadOnly.value || move.spread)
			.filter((move) => !needle || move.name.toLowerCase().includes(needle))
			.sort((a, b) => {
				const primary = compare(a, b) * direction;
				// Break ties (e.g. equal power, equal type) by name so the order stays stable.
				return primary !== 0 ? primary : a.name.localeCompare(b.name);
			});
	});

	let selectedMove = $derived(
		moveIndex.some((entry) => entry.name === selection.value) ? selection.value : null
	);
	let learners = $derived.by(() =>
		selectedMove
			? pokemon
					.filter((entry) => entry.legalMoves.includes(selectedMove!))
					.filter(
						(entry) =>
							!pokemonTypeFilter.value ||
							entry.types.some((type) => type === pokemonTypeFilter.value)
					)
			: []
	);

	// Drilling into a move's detail (or back out of it) unmounts the button that was
	// clicked, which otherwise drops keyboard focus to <body> — move it to the next
	// view's first control instead (see M9 in the review).
	let searchInputEl: HTMLInputElement | undefined = $state();
	let backButtonEl: HTMLButtonElement | undefined = $state();
	let hasMounted = false;
	$effect(() => {
		void selectedMove;
		if (!hasMounted) {
			hasMounted = true;
			return;
		}
		if (selectedMove) backButtonEl?.focus();
		else searchInputEl?.focus();
	});
</script>

<header class="page-intro">
	<h1>Moves</h1>
	<p>Browse moves and see which eligible Pokémon can learn them.</p>
</header>

{#if !selectedMove}
	<div class="browse-controls">
		<label
			>Search moves by name<input
				type="search"
				bind:this={searchInputEl}
				bind:value={query.value}
			/></label
		>
		<label
			>Move type<select bind:value={moveTypeFilter.value}>
				<option value="">All types</option>
				{#each TYPES as type}<option value={type}>{type}</option>{/each}
			</select></label
		>
		<label
			>Category<select bind:value={moveCategoryFilter.value}>
				<option value="">All categories</option>
				{#each ['Physical', 'Special', 'Status'] as category}<option value={category}
						>{category}</option
					>{/each}
			</select></label
		>
		<label class="browse-check"
			><input
				type="checkbox"
				checked={spreadOnly.value === '1'}
				onchange={(event) => (spreadOnly.value = event.currentTarget.checked ? '1' : '')}
			/> Spread moves</label
		>
		<label
			>Sort by<select aria-label="Sort moves by" bind:value={order.value}>
				{#each sortOptions as [key, ascending, descending]}
					<option value={key}>{ascending}</option>
					<option value={key + '-desc'}>{descending}</option>
				{/each}
			</select></label
		>
		{#if query.value || moveTypeFilter.value || moveCategoryFilter.value || spreadOnly.value}
			<button
				type="button"
				onclick={() => {
					updateBrowse({ q: '', type: '', category: '', spread: '' });
					searchInputEl?.focus();
				}}>Clear filters</button
			>
		{/if}
	</div>
	<p class="results-count" role="status">{filteredMoves.length} moves</p>

	{#if filteredMoves.length}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to horizontal scrolling.) -->
		<div class="lookup-table" role="region" aria-label="Move results" tabindex="0">
			<table aria-label="Legal moves">
				<thead
					><tr
						><th scope="col">Move</th><th scope="col">Type</th><th scope="col">Category</th><th
							scope="col">Power</th
						><th scope="col">Accuracy</th><th scope="col">Learners</th></tr
					></thead
				>
				<tbody>
					{#each filteredMoves as move (move.name)}
						<tr>
							<td>
								<button type="button" class="lookup-entry" onclick={() => select(move.name)}
									>{move.name}</button
								>
								<div class="lookup-effect">{move.description}</div>
							</td>
							<td><TypeBadge type={move.type} compact /></td>
							<td
								>{move.category}{#if move.spread}
									<span class="lookup-effect">· Spread</span>{/if}</td
							>
							<td class="lookup-number">{move.power || '—'}</td>
							<td class="lookup-number">{move.accuracy ? `${move.accuracy}%` : '—'}</td>
							<td class="lookup-number">{move.learners}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<ul class="move-list">
			{#each filteredMoves as move (move.name)}
				<li>
					<button class="move-row" onclick={() => select(move.name)}>
						<span class="move-name">{move.name}</span>
						<TypeBadge type={move.type} compact />
						<span class="move-category">{move.category}</span>
						{#if move.power}<span class="move-power">{move.power} pow</span>{/if}
						{#if move.accuracy}<span class="move-accuracy">{move.accuracy}% acc</span>{/if}
						{#if move.spread}<span class="move-spread">Spread</span>{/if}
						<span class="move-learners">{move.learners} Pokémon</span>
						<span class="move-description">{move.description}</span>
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty-copy">No moves match these filters.</p>
	{/if}
{:else}
	{@const details = moveDetails(selectedMove)}
	<div class="move-detail-header">
		<button bind:this={backButtonEl} class="back-button" onclick={() => select('')}
			><ArrowLeft size={16} /> Back to moves</button
		>
		<div class="move-detail-title">
			<h2>{selectedMove}</h2>
			<TypeBadge type={details.type} compact />
			<span>{details.category}</span>
			{#if details.power}<span>{details.power} power</span>{/if}
			{#if details.accuracy}<span>{details.accuracy}% accuracy</span>{/if}
			{#if details.spread}<span>Spread</span>{/if}
		</div>
		<p class="move-detail-description">{details.description}</p>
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
		<p><strong>{learners.length}</strong> matching Pokémon</p>
	</div>

	{#if learners.length}
		<ul class="results">
			{#each learners as entry (entry.showdownId)}
				<li>
					<a class="row-main" href={pokemonHref(entry)}>
						<img src={entry.sprite || SPRITE_FALLBACK} alt="" onerror={useSpriteFallback} />
						<span>
							<b>{entry.name}</b>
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
	.move-list {
		list-style: none;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.4rem;
		margin: 0;
		padding: 0;
	}
	.move-list li {
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--paper);
		box-shadow: var(--shadow);
	}
	.move-row {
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
	.move-row:hover {
		background: var(--accent-soft);
	}
	.move-name {
		flex: 1 1 auto;
		min-width: min(100%, 8rem);
		max-width: 100%;
		overflow-wrap: anywhere;
		font-size: 0.95rem;
		font-weight: 700;
	}
	.move-category,
	.move-power,
	.move-accuracy,
	.move-spread,
	.move-learners {
		font-size: 0.72rem;
		font-weight: 800;
		color: var(--muted);
		text-transform: uppercase;
		letter-spacing: 0.03em;
	}
	.move-spread {
		color: var(--accent-deep);
	}
	.move-learners {
		margin-left: auto;
		text-transform: none;
		font-weight: 700;
	}
	.move-description {
		flex-basis: 100%;
		font-size: 0.82rem;
		font-weight: 400;
		text-transform: none;
		letter-spacing: normal;
		color: var(--muted);
	}
	.move-detail-header {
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
	.move-detail-title {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.move-detail-title h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.5rem;
		letter-spacing: -0.02em;
	}
	.move-detail-title span {
		font-size: 0.65rem;
		font-weight: 800;
		color: var(--muted);
		text-transform: uppercase;
		letter-spacing: 0.03em;
	}
	.move-detail-description {
		margin: 0;
		color: var(--muted);
		font-size: 0.78rem;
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
		font-size: 0.78rem;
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
		.move-row {
			flex-direction: column;
			align-items: flex-start;
		}
		.move-learners {
			margin-left: 0;
		}
	}
	@media (min-width: 740px) {
		.move-list {
			display: none;
		}
	}
</style>
