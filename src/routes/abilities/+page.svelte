<script lang="ts">
	import { profileFrom } from '$lib/browse-state';
	import { resolve } from '$app/paths';
	import { withFormat } from '$lib/links';
	import AbilityFinder from '$lib/components/AbilityFinder.svelte';
	import type { PokemonRecord } from '$lib/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function pokemonHref(entry: PokemonRecord) {
		return profileFrom(
			withFormat(resolve('/pokemon/[showdownId]', { showdownId: entry.showdownId }), data.format)
		);
	}
</script>

<svelte:head><title>Abilities · Champions Usage Browser</title></svelte:head>

<AbilityFinder pokemon={data.pokemon} {pokemonHref} />
