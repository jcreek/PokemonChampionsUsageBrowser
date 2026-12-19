import { pushState, replaceState } from '$app/navigation';
import { page } from '$app/state';
import { browser } from '$app/environment';
import type { ResolvedPathname } from '$app/types';

export function browseParam(key: string, fallback = '', choices?: readonly string[]) {
	return {
		get value() {
			const value = browser
				? new URLSearchParams(page.state.browseSearch ?? page.url.search).get(key)
				: null;
			return value !== null && (!choices || choices.includes(value)) ? value : fallback;
		},
		set value(value: string) {
			updateBrowse({ [key]: value === fallback ? '' : value });
		}
	};
}

export function updateBrowse(values: Record<string, string>, navigate = false) {
	const url = new URL(location.href);
	for (const [key, value] of Object.entries(values)) {
		if (value) url.searchParams.set(key, value);
		else url.searchParams.delete(key);
	}
	const state = { ...page.state, browseSearch: url.search };
	// The current URL already includes the deployed base path.
	if (navigate) {
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		pushState(url, state);
	} else {
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		replaceState(url, state);
	}
}

export function profileFrom(path: ResolvedPathname): ResolvedPathname {
	if (!browser) return path;
	const params = new URLSearchParams({
		from: page.url.pathname + (page.state.browseSearch ?? page.url.search)
	});
	return `${path}&${params}` as ResolvedPathname;
}
