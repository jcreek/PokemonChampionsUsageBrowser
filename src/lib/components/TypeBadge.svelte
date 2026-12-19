<script lang="ts">
	let { type, compact = false }: { type: string; compact?: boolean } = $props();
</script>

<span class:compact class="type-badge type-{type.toLowerCase()}">{type}</span>

<style>
	.type-badge {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 4.35rem;
		padding: 0.25rem 0.55rem;
		border-radius: 0.4rem;
		font-size: 0.68rem;
		font-weight: 650;
		letter-spacing: 0.015em;
		--type-color: #687685;
		color: color-mix(in srgb, var(--type-color) 56%, #111816);
		background: color-mix(in srgb, var(--type-color) 17%, white);
	}
	.compact {
		min-width: 0;
		padding: 0.17rem 0.42rem;
		font-size: 0.63rem;
	}
	.type-normal {
		--type-color: #73766d;
	}
	.type-fire {
		--type-color: #c74e28;
	}
	.type-water {
		--type-color: #3a77be;
	}
	.type-electric {
		--type-color: #91700f;
	}
	.type-grass {
		--type-color: #498242;
	}
	.type-ice {
		--type-color: #397e8d;
	}
	.type-fighting {
		--type-color: #aa4138;
	}
	.type-poison {
		--type-color: #8954a0;
	}
	.type-ground {
		--type-color: #976d39;
	}
	.type-flying {
		--type-color: #5c75a8;
	}
	.type-psychic {
		--type-color: #c54871;
	}
	.type-bug {
		--type-color: #6a7c2b;
	}
	.type-rock {
		--type-color: #867345;
	}
	.type-ghost {
		--type-color: #63577d;
	}
	.type-dragon {
		--type-color: #665ab4;
	}
	.type-dark {
		--type-color: #544b46;
	}
	.type-steel {
		--type-color: #5e7984;
	}
	.type-fairy {
		--type-color: #b45483;
	}
</style>
