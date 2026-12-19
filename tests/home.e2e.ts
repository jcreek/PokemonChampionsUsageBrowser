import { expect, test } from '@playwright/test';
import { appUrl, BASE_PATH } from './base-path';

const emptyUsage = {
	position: null,
	topMove: null,
	topMovePct: null,
	topItem: null,
	topItemPct: null,
	topAbility: null,
	topAbilityPct: null,
	topNature: null,
	topNaturePct: null,
	topTeammate: null,
	topTeammatePct: null,
	topSpread: null,
	megaStoneUsage: null,
	megaStoneRank: null
};

const mawile = {
	name: 'Mawile',
	battleName: 'Mawile',
	showdownId: 'mawile',
	speciesNumber: 303,
	sprite: 'https://championsbattledata.com/pokemon_champions_assets/pokemon/Mawile.png',
	types: ['Steel', 'Fairy'],
	abilities: ['Intimidate'],
	stats: { hp: 125, attack: 105, defense: 125, spAttack: 75, spDefense: 95, speed: 70 },
	forms: [],
	megaForms: [
		{
			name: 'Mega Mawile',
			savedName: 'Mega Mawile',
			kind: 'Mega',
			types: ['Steel', 'Fairy'],
			abilities: ['Huge Power'],
			stats: { hp: 125, attack: 155, defense: 165, spAttack: 95, spDefense: 135, speed: 70 },
			sprite: ''
		}
	],
	legalMoves: ['Play Rough', 'Sucker Punch', 'Protect', 'Iron Head'],
	usage: {
		...emptyUsage,
		position: 37,
		topMove: 'Play Rough',
		topMovePct: 97.6,
		topItem: 'Mawilite',
		topItemPct: 99.1,
		megaStoneUsage: 99.1,
		megaStoneRank: 1
	}
};

const garchomp = {
	name: 'Garchomp',
	battleName: 'Garchomp',
	showdownId: 'garchomp',
	speciesNumber: 445,
	sprite: 'https://championsbattledata.com/pokemon_champions_assets/pokemon/Garchomp.png',
	types: ['Dragon', 'Ground'],
	abilities: ['Rough Skin'],
	stats: { hp: 183, attack: 150, defense: 115, spAttack: 90, spDefense: 105, speed: 134 },
	forms: [],
	megaForms: [],
	legalMoves: ['Earthquake', 'Dragon Claw', 'Protect', 'Rock Slide'],
	usage: { ...emptyUsage, position: 1, topMove: 'Earthquake', topItem: 'Life Orb' }
};

function rosterFixture(pokemon: unknown[]) {
	return {
		pokemon,
		items: ['Mawilite', 'Life Orb'],
		natures: ['Adamant', 'Brave'],
		generatedAt: '2026-08-29T00:50:01.077Z',
		dataVersion: 'test',
		stale: false
	};
}

test.beforeEach(async ({ page }) => {
	await page.route('**/api/pokemon/*.json', (route) =>
		route.fulfill({ json: rosterFixture([mawile]) })
	);
	await page.route('**/api/pokemon/*/mawile/usage', (route) =>
		route.fulfill({
			json: {
				pokemon: 'Mawile',
				showdownId: 'mawile',
				format: 'Doubles',
				generatedAt: '2026-08-29T00:50:01.077Z',
				stale: false,
				current: [{ category: 'move', rank: 1, name: 'Play Rough', percentage: 97.6 }],
				daily: []
			}
		})
	);
});

test('explores the current field and opens a Pokémon detail page', async ({ page }) => {
	await page.goto(`${BASE_PATH}/`);
	await expect(page.getByRole('heading', { name: 'Doubles Pokémon usage' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Mawile' })).toBeVisible();

	await page.getByRole('link', { name: 'Mawile' }).click();
	await expect(page).toHaveURL(appUrl('/pokemon/mawile'));
	await expect(page.getByRole('heading', { name: 'Mawile', exact: true })).toBeVisible();
	await expect(page.getByText("This Pokemon's Attack is doubled.")).toBeVisible();

	const statsPanel = page.locator('.stat-panel');
	await statsPanel.getByRole('button', { name: 'Mega Mawile' }).click();
	await expect(statsPanel.getByRole('heading', { name: 'Mega Mawile stats' })).toBeVisible();
	await expect(statsPanel.getByText('+50')).toBeVisible();

	await page.getByRole('link', { name: 'Back to results' }).click();
	await expect(page).toHaveURL(appUrl('/'));
});

test('returns to the field on Escape, mirroring the old drawer close', async ({ page }) => {
	await page.goto(`${BASE_PATH}/pokemon/mawile`);
	await expect(page.getByRole('heading', { name: 'Mawile', exact: true })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page).toHaveURL(appUrl('/'));
});

test('shows the Mega Stone as ranked-but-not-top rather than blank when it is not the top item', async ({
	page
}) => {
	await page.route('**/api/pokemon/*.json', (route) =>
		route.fulfill({
			json: rosterFixture([
				{
					...mawile,
					usage: { ...mawile.usage, megaStoneUsage: null, megaStoneRank: 2, topItem: 'Life Orb' }
				}
			])
		})
	);
	await page.goto(`${BASE_PATH}/`);
	await expect(page.getByRole('cell', { name: 'Ranked #2' })).toBeVisible();
});

test('opens a Pokémon through its name, keeping the base path', async ({ page }) => {
	await page.goto(`${BASE_PATH}/?format=Singles`);
	await page.getByRole('link', { name: /Mawile/ }).click();
	await expect(page).toHaveURL(appUrl('/pokemon/mawile'));
	await expect(page).toHaveURL(/format=Singles/);
	await expect(page.getByRole('heading', { name: 'Mawile', exact: true })).toBeVisible();
});

test('switches battle formats and carries the format across navigation', async ({ page }) => {
	await page.goto(`${BASE_PATH}/`);
	await page.getByLabel('Format').selectOption('Singles');
	await expect(page).toHaveURL(/format=Singles/);
	await expect(page.getByRole('heading', { name: 'Singles Pokémon usage' })).toBeVisible();

	await page.getByRole('link', { name: 'Mawile' }).click();
	await expect(page).toHaveURL(/format=Singles/);
	await expect(page.getByText('Singles · Usage position #37')).toBeVisible();
});

test('browses moves and follows a learner to its detail page', async ({ page }) => {
	await page.goto(`${BASE_PATH}/moves`);
	await expect(page.getByRole('heading', { name: 'Moves' })).toBeVisible();
	await expect(page.getByRole('table', { name: 'Legal moves' })).toBeVisible();
	await expect(page.getByText('4 moves')).toBeVisible();

	await page.getByLabel('Search moves by name').fill('Iron Head');
	await expect(page.getByText('1 moves')).toBeVisible();
	await page.getByRole('button', { name: /Iron Head/ }).click();

	await expect(page.getByRole('button', { name: 'Back to moves' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Iron Head', exact: true })).toBeVisible();
	await expect(page.getByText('1 matching Pokémon')).toBeVisible();

	await page.getByRole('link', { name: 'Mawile' }).click();
	await expect(page).toHaveURL(appUrl('/pokemon/mawile'));
	await page.getByRole('link', { name: 'Back to results' }).click();
	await expect(page.getByRole('heading', { name: 'Iron Head', exact: true })).toBeVisible();
});

test('browses abilities and follows a holder to its detail page', async ({ page }) => {
	await page.goto(`${BASE_PATH}/abilities`);
	await expect(page.getByRole('heading', { name: 'Abilities' })).toBeVisible();
	await page.getByLabel('Search abilities by name or effect').fill('Intimidate');
	await expect(page.getByRole('table', { name: 'Available abilities' })).toBeVisible();
	await page.getByRole('button', { name: 'Intimidate', exact: true }).click();
	await page.getByRole('link', { name: 'Mawile' }).click();
	await expect(page).toHaveURL(appUrl('/pokemon/mawile'));
});

test('shows a distinct error with retry when usage data fails to load, and recovers', async ({
	page
}) => {
	let usageShouldFail = true;
	await page.route('**/api/pokemon/*/mawile/usage', (route) => {
		if (usageShouldFail) return route.fulfill({ status: 500, body: 'nope' });
		return route.fulfill({
			json: {
				pokemon: 'Mawile',
				showdownId: 'mawile',
				format: 'Doubles',
				generatedAt: '2026-08-29T00:50:01.077Z',
				stale: false,
				current: [{ category: 'move', rank: 1, name: 'Play Rough', percentage: 97.6 }],
				daily: []
			}
		});
	});
	await page.goto(`${BASE_PATH}/pokemon/mawile`);

	await expect(page.getByText("Couldn't load usage data.")).toBeVisible();
	await expect(page.getByText('No ladder data yet')).toHaveCount(0);

	usageShouldFail = false;
	await page.getByRole('button', { name: 'Retry' }).first().click();
	await expect(page.getByText('97.6%')).toBeVisible();
});

test('shows an empty state when filters match nothing, with a way to clear them', async ({
	page
}) => {
	await page.goto(`${BASE_PATH}/`);
	await page.getByLabel('Search Pokémon').fill('nonexistent-species');
	await expect(page.getByRole('heading', { name: 'No Pokémon match these filters' })).toBeVisible();
	await page.getByRole('button', { name: 'Clear filters' }).click();
	await expect(page.getByRole('link', { name: /Mawile/ })).toBeVisible();
});

test('sorts by a usage column', async ({ page }) => {
	await page.route('**/api/pokemon/*.json', (route) =>
		route.fulfill({ json: rosterFixture([mawile, garchomp]) })
	);
	await page.goto(`${BASE_PATH}/`);
	const firstRow = () => page.locator('tbody tr').first();
	await expect(firstRow()).toContainText('Garchomp'); // position 1 sorts first by default

	await page.getByRole('button', { name: 'Pokémon', exact: true }).click();
	await expect(firstRow()).toContainText('Garchomp'); // also alphabetically first
	await page.getByRole('button', { name: 'Mega Stone' }).click();
	await expect(firstRow()).toContainText('Mawile'); // only Mawile has mega-stone usage
});

test('reverses the sort order', async ({ page }) => {
	await page.route('**/api/pokemon/*.json', (route) =>
		route.fulfill({ json: rosterFixture([mawile, garchomp]) })
	);
	await page.goto(`${BASE_PATH}/`);
	const firstRow = () => page.locator('tbody tr').first();
	const rank = page.getByRole('columnheader', { name: 'Usage rank' });
	await expect(firstRow()).toContainText('Garchomp');
	await expect(rank).toHaveAttribute('aria-sort', 'ascending');

	await rank.getByRole('button').focus();
	await page.keyboard.press('Enter');
	await expect(rank.getByRole('button')).toBeFocused();
	await expect(rank).toHaveAttribute('aria-sort', 'descending');
	await expect(firstRow()).toContainText('Mawile');

	// Blanks stay at the bottom even when reversed: Garchomp has no mega-stone usage.
	await page.getByRole('button', { name: 'Mega Stone' }).click();
	await expect(page.getByRole('columnheader', { name: 'Mega Stone' })).toHaveAttribute(
		'aria-sort',
		'descending'
	);
	await page.getByRole('button', { name: 'Mega Stone' }).click();
	await expect(firstRow()).toContainText('Mawile');
});

test('falls back to a placeholder sprite instead of a broken image', async ({ page }) => {
	await page.goto(`${BASE_PATH}/pokemon/mawile`);
	const statsPanel = page.locator('.stat-panel');
	// Mega Mawile's fixture sprite is '' — this used to render <img src=""> (a broken-image
	// glyph with no visual meaning); it should now show the placeholder instead.
	await statsPanel.getByRole('button', { name: 'Mega Mawile' }).click();
	const src = await page.locator('.identity img').getAttribute('src');
	expect(src).toContain('data:image/svg+xml');
});

test('keeps the roster usable at narrow widths and sorts via the mobile menu', async ({ page }) => {
	await page.route('**/api/pokemon/*.json', (route) =>
		route.fulfill({ json: rosterFixture([mawile, garchomp]) })
	);
	await page.setViewportSize({ width: 320, height: 844 });
	await page.goto(`${BASE_PATH}/`);
	await expect(page.getByRole('heading', { name: 'Doubles Pokémon usage' })).toBeVisible();
	await expect(page.getByRole('table')).toBeHidden();
	await expect(page.locator('.mobile-roster li').first()).toContainText('Garchomp');
	await page.getByLabel('Sort Pokémon').selectOption('position-reverse');
	await expect(page.locator('.mobile-roster li').first()).toContainText('Mawile');
	for (const width of [320, 390]) {
		await page.setViewportSize({ width, height: 844 });
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
		).toBe(true);
	}
	await page.setViewportSize({ width: 1200, height: 844 });
	await expect(page.locator('tbody tr').first()).toContainText('Mawile');
});

test('restores a filtered roster on reload and return from a profile', async ({ page }) => {
	await page.goto(`${BASE_PATH}/?type=Steel&mega=1`);
	await page.getByLabel('Search Pokémon').fill('Maw');
	await expect(page).toHaveURL(/q=Maw/);
	await page.reload();
	await expect(page.getByLabel('Search Pokémon')).toHaveValue('Maw');
	await page.getByRole('link', { name: /Mawile/ }).click();
	await expect(page).toHaveURL(appUrl('/pokemon/mawile'));
	await page.goBack();
	await expect(page.getByLabel('Search Pokémon')).toHaveValue('Maw');
	await page.getByRole('link', { name: /Mawile/ }).click();
	await page.getByRole('link', { name: 'Back to results' }).click();
	await expect(page.getByLabel('Pokémon type')).toHaveValue('Steel');
	await expect(page.getByLabel('Mega available')).toBeChecked();
	await expect(page.getByLabel('Search Pokémon')).toHaveValue('Maw');
});

test('returns keyboard focus to search after clearing filters on each browser page', async ({
	page
}) => {
	for (const [path, label] of [
		['/', 'Search Pokémon'],
		['/moves', 'Search moves by name'],
		['/abilities', 'Search abilities by name or effect']
	]) {
		await page.goto(`${BASE_PATH}${path}`);
		const search = page.getByLabel(label);
		await search.fill('nonexistent');
		const clear = page.getByRole('button', { name: 'Clear filters' });
		await clear.focus();
		await page.keyboard.press('Enter');
		await expect(search).toHaveValue('');
		await expect(search).toBeFocused();
	}
});

test('restores a move selection and its learner filter across back and forward', async ({
	page
}) => {
	await page.goto(`${BASE_PATH}/moves?q=iron&sort=power-desc`);
	await page.getByRole('button', { name: /Iron Head/ }).click();
	await expect(page.getByRole('button', { name: 'Back to moves' })).toBeFocused();
	await page.getByLabel('Filter by Pokémon type').selectOption('Fairy');
	await expect(page).toHaveURL(/pokemonType=Fairy/);
	await page.goBack();
	await expect(page.getByLabel('Search moves by name')).toHaveValue('iron');
	await expect(page.getByLabel('Sort moves by')).toHaveValue('power-desc');
	await page.goForward();
	await expect(page.getByLabel('Filter by Pokémon type')).toHaveValue('Fairy');
	await expect(page.getByRole('link', { name: 'Mawile' })).toBeVisible();
});

test('handles malformed browse queries and safely falls back for invalid return paths', async ({
	page
}) => {
	await page.goto(`${BASE_PATH}/?type=invalid&mega=false&sort=invalid`);
	await expect(page.getByLabel('Pokémon type')).toHaveValue('');
	await expect(page.getByLabel('Mega available')).not.toBeChecked();
	await expect(page.getByRole('columnheader', { name: 'Usage rank' })).toHaveAttribute(
		'aria-sort',
		'ascending'
	);
	await page.goto(`${BASE_PATH}/abilities?ability=unknown&sort=invalid`);
	await expect(page.getByLabel('Sort abilities by')).toHaveValue('name');
	for (const from of ['https://example.invalid/moves', BASE_PATH + '/pokemon/mawile', 'http://[']) {
		await page.goto(`${BASE_PATH}/pokemon/mawile?format=Singles&from=${encodeURIComponent(from)}`);
		await expect(page.getByRole('link', { name: 'Back to results' })).toHaveAttribute(
			'href',
			BASE_PATH + '/?format=Singles'
		);
	}
});

test('shows the value driving Mega Stone sorting on mobile', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`${BASE_PATH}/?sort=mega`);
	const stone = page.locator('.mobile-roster dl > div').filter({ hasText: 'Mega Stone' });
	await expect(stone).toContainText('99.1%');
});

test('keeps the selected format when opening the home link', async ({ page }) => {
	await page.goto(`${BASE_PATH}/moves?format=Singles`);
	await page.getByRole('link', { name: 'Champions Usage Browser home' }).click();
	await expect(page.getByRole('heading', { name: 'Singles Pokémon usage' })).toBeVisible();
});

test('fits all browse and profile views at 320 pixels', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 740 });
	for (const [path, heading] of [
		['/', 'Doubles Pokémon usage'],
		['/moves', 'Moves'],
		['/moves?move=Iron+Head', 'Iron Head'],
		['/abilities', 'Abilities'],
		['/abilities?ability=Huge+Power', 'Huge Power'],
		['/pokemon/mawile', 'Mawile']
	]) {
		await page.goto(`${BASE_PATH}${path}`);
		await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
			path
		).toBeLessThanOrEqual(320);
	}
});

test('ends the freshness loading state when the data source is unavailable', async ({ page }) => {
	await page.route('**/api/pokemon/*.json', (route) => route.fulfill({ status: 503 }));
	await page.goto(`${BASE_PATH}/`);
	await expect(page.getByRole('heading', { name: 'Battle data is unavailable' })).toBeVisible();
	await expect(page.getByText('Timestamp unavailable')).toBeVisible();
	await expect(page.getByText('Checking source…')).toBeHidden();
});

test('uses compact lookup lists on phones with usable result buttons', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	for (const [route, tableName, resultName] of [
		['moves', 'Legal moves', 'Iron Head'],
		['abilities', 'Available abilities', 'Huge Power']
	]) {
		await page.goto(`${BASE_PATH}/${route}`);
		await expect(page.getByRole('table', { name: tableName })).toBeHidden();
		await page.getByRole('button', { name: new RegExp('^' + resultName) }).click();
		await expect(page.getByRole('heading', { name: resultName, exact: true })).toBeVisible();
	}
});

test('reflows all page headers with enlarged text', async ({ page }) => {
	for (const width of [320, 768]) {
		await page.setViewportSize({ width, height: 900 });
		for (const path of ['/', '/moves', '/abilities', '/pokemon/mawile']) {
			await page.goto(`${BASE_PATH}${path}`);
			await expect(page.locator('main h1')).toBeVisible();
			await page.addStyleTag({ content: 'html { font-size: 200% }' });
			const layoutWidth = await page.evaluate(() => document.documentElement.scrollWidth);
			expect(layoutWidth, `${path} at ${width}px`).toBeLessThanOrEqual(width);
		}
	}
});
