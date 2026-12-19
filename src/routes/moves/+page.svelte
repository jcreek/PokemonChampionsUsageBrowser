<script lang="ts">
	import { profileFrom } from '$lib/browse-state';
	import { resolve } from '$app/paths';
	import { withFormat } from '$lib/links';
	import MoveFinder from '$lib/components/MoveFinder.svelte';
	import type { PokemonRecord } from '$lib/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function pokemonHref(entry: PokemonRecord) {
		return profileFrom(
			withFormat(resolve('/pokemon/[showdownId]', { showdownId: entry.showdownId }), data.format)
		);
	}
</script>

<svelte:head><title>Moves · Champions Usage Browser</title></svelte:head>

<MoveFinder pokemon={data.pokemon} {pokemonHref} />
