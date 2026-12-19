// The e2e suite builds and serves the app under the same kind of base path GitHub Pages
// uses (https://<host>/<repo>/), so a link or goto() that drops the base fails here
// instead of only in production.
export const BASE_PATH = '/PokemonChampionsUsageBrowser';

/** Matches a URL whose path is exactly `BASE_PATH + path`, with any query string. */
export function appUrl(path: string): RegExp {
	const escaped = `${BASE_PATH}${path}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`^https?://[^/]+${escaped}(\\?.*)?$`);
}
