import type { ResolvedPathname } from '$app/types';
import type { BattleFormat } from './types';

/**
 * Adds the selected format to an app path from `resolve()`. Keeping the ResolvedPathname
 * type lets the svelte/no-navigation-without-resolve lint rule see that the path went
 * through resolve() and so carries the deployment's base path (GitHub Pages serves this
 * app under /<repo>/), which plain `goto('/pokemon/...')` calls had dropped.
 */
export function withFormat(path: ResolvedPathname, format: BattleFormat): ResolvedPathname {
	return `${path}?format=${format}` as ResolvedPathname;
}
