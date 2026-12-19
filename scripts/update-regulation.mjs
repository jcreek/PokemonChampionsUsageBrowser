import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Dex } from '@pkmn/dex';

// The current regulation is discovered from the official news feed: every "Regulation Set
// <id>" notice still listed there is read for its duration and eligibility link, and the one
// in force now is used. REGULATION_NOTICE_URL pins a single notice instead (for testing).
const NEWS_BASE_URL = 'https://champions-news.pokemon-home.com/en/';
const NEWS_FEED_URL = `${NEWS_BASE_URL}json/list.json`;
const REGULATIONS_INFO_KIND = 12;
const NOTICE_URL_OVERRIDE = process.env.REGULATION_NOTICE_URL;
const API_URL = 'https://championsbattledata.com/api';
const OUTPUT = resolve('src/lib/data/current-regulation.json');
const MOVE_OUTPUT = resolve('src/lib/data/move-metadata.json');
const ABILITY_OUTPUT = resolve('src/lib/data/ability-metadata.json');
const ITEM_OUTPUT = resolve('src/lib/data/held-items.json');
const REPORT = resolve('artifacts/regulation-validation.md');
const dex = Dex.forGen(9);

function normalizeHeldItem(value) {
	return String(value)
		.trim()
		.replace(/^Mega niumite$/i, 'Meganiumite')
		.replace(/^Tyra nitarite$/i, 'Tyranitarite');
}

export function splitNames(value) {
	if (Array.isArray(value)) return value.flatMap(splitNames);
	if (typeof value !== 'string') return [];
	return value
		.split('|')
		.map((name) => name.trim())
		.filter(Boolean);
}

// Battle Data lists forms it hasn't mapped to Showdown as "<Species> Form <n>" with
// showdownId: null. <n> is the in-game form index (the official "-00n" formId suffix), and
// Showdown's formeOrder lists formes in that same order, so the Showdown ID is recoverable.
function parseFormName(name) {
	const match = /^(.+) Form (\d+)$/.exec(String(name ?? ''));
	return match ? { species: match[1], formIndex: Number(match[2]) } : null;
}

export function resolveFormShowdownId(name) {
	const parsed = parseFormName(name);
	if (!parsed) return null;
	const base = dex.species.get(parsed.species);
	const forme = base.exists ? base.formeOrder?.[parsed.formIndex] : undefined;
	const species = forme ? dex.species.get(forme) : undefined;
	return species?.exists ? species.id : null;
}

const hasCurrentData = (entry) =>
	(entry.battleDataCsvs ?? []).some((csv) => csv.season === 'Current');

/**
 * Fills in Showdown IDs for "Form <n>" entries. A resolved ID can collide with an older,
 * labelled entry for the same form (e.g. "Paldean Tauros Combat Breed" vs "Tauros Form 1");
 * the one still receiving Current-season data wins. If both are (upstream mislabelled one,
 * as with "Alolan Persian" vs "Persian Form 1"), neither is trusted and both are dropped.
 */
export function withResolvedShowdownIds(index) {
	const pokemon = index.pokemon.map((entry) => {
		if (entry.showdownId) return entry;
		const showdownId = resolveFormShowdownId(entry.name);
		if (!showdownId) return entry;
		const { formIndex } = parseFormName(entry.name);
		return { ...entry, showdownId, showdownIdResolved: true, formIndex };
	});
	const byId = new Map();
	for (const entry of pokemon) {
		if (!entry.showdownId) continue;
		byId.set(entry.showdownId, [...(byId.get(entry.showdownId) ?? []), entry]);
	}
	const dropped = new Set();
	const collisions = [];
	for (const [showdownId, entries] of byId) {
		if (entries.length < 2 || !entries.some((entry) => entry.showdownIdResolved)) continue;
		const current = entries.filter(hasCurrentData);
		const kept = current.length === 1 ? current[0] : null;
		collisions.push({
			showdownId,
			entries: entries.map((entry) => entry.name),
			kept: kept?.name ?? null
		});
		for (const entry of entries) if (entry !== kept) dropped.add(entry);
	}
	return {
		...index,
		pokemon: pokemon.map((entry) => (dropped.has(entry) ? { ...entry, showdownId: null } : entry)),
		collisions
	};
}

function hash(value) {
	return createHash('sha256').update(value).digest('hex');
}

function words(value) {
	const replacements = {
		alolan: 'alola',
		galarian: 'galar',
		hisuian: 'hisui',
		paldean: 'paldea',
		// Showdown's male form is the unsuffixed base ("Meowstic" / "Meowstic-F"), so "Male"
		// must contribute nothing; mapping it to "m" made "Meowstic (Male)" match "Meowstic-F".
		male: '',
		female: 'f'
	};
	const tokens = value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
		.split(/\s+/)
		.map((word) => replacements[word] ?? word)
		.filter((word) => word && !['form', 'forme', 'breed', 'variety'].includes(word));
	return [...new Set(tokens)].sort();
}

export function similarity(a, b) {
	const left = words(a);
	const right = words(b);
	const common = left.filter((word) => right.includes(word)).length;
	return common * 10 - Math.abs(left.length - right.length);
}

const MONTHS = [
	'january',
	'february',
	'march',
	'april',
	'may',
	'june',
	'july',
	'august',
	'september',
	'october',
	'november',
	'december'
];

/** Parses the notice's "Wednesday, December 2, 2026, at 02:00 UTC" into an ISO timestamp. */
export function parseNoticeDate(text) {
	const match =
		/^(?:[A-Za-z]+,\s*)?([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),?\s+at\s+(\d{1,2}):(\d{2})\s+UTC$/.exec(
			text.trim()
		);
	const month = match ? MONTHS.indexOf(match[1].toLowerCase()) : -1;
	if (!match || month < 0) throw new Error(`Unrecognised notice date: "${text.trim()}".`);
	const [, , day, year, hour, minute] = match.map(Number);
	return new Date(Date.UTC(year, month, day, hour, minute)).toISOString();
}

/** The "Regulation Set <id>" notices the official news feed still lists. */
export function regulationNotices(feed, now = new Date()) {
	if (!Array.isArray(feed?.data)) throw new Error('Official news feed has no data array.');
	return (
		feed.data
			.filter((item) => Number(item.infoKind) === REGULATIONS_INFO_KIND)
			.map((item) => ({ item, match: /^Regulation Set ([A-Z0-9]+-[A-Z0-9]+)\b/.exec(item.title) }))
			.filter(({ match }) => match)
			// The feed's endAt is when the article stops being listed (the regulation's end, so
			// far); expired notices are skipped so a changed layout in an old one can't block.
			.filter(({ item }) => !item.endAt || Number(item.endAt) * 1000 > now.getTime())
			.map(({ item, match }) => ({
				id: match[1],
				url: new URL(String(item.link), NEWS_BASE_URL).href
			}))
	);
}

/** Reads the regulation's id, duration and eligibility list link from its official notice. */
export function parseNotice(html) {
	const title = /class="article-title">\s*Regulation Set ([A-Z0-9]+-[A-Z0-9]+)\b/.exec(html);
	if (!title) throw new Error('Notice has no "Regulation Set" article title.');
	const id = title[1];
	const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const duration = new RegExp(
		`<h1>\\s*Regulation Set ${escaped} Duration\\s*</h1>\\s*([^<]+?)\\s+to\\s+([^<]+?)\\s*<`
	).exec(html);
	if (!duration) throw new Error(`Notice for ${id} has no recognisable duration.`);
	const startsAt = parseNoticeDate(duration[1]);
	const endsAt = parseNoticeDate(duration[2]);
	if (startsAt >= endsAt) throw new Error(`Notice for ${id} ends before it starts.`);
	const links = [
		...new Set(
			[
				...html.matchAll(
					/href="(https:\/\/web-view\.app\.pokemonchampions\.jp\/battle\/pages\/events\/[A-Za-z0-9]+\/en\/pokemon\.html)"/g
				)
			].map((match) => match[1])
		)
	];
	if (links.length !== 1)
		throw new Error(`Notice for ${id} links ${links.length} eligible Pokémon lists, expected 1.`);
	if (!html.includes('Duplicate held items'))
		throw new Error(`Notice for ${id} no longer states the duplicate held item rule.`);
	return { id, startsAt, endsAt, eligibleUrl: links[0] };
}

/** Picks the one regulation in force at `now`, and reports any announced to start later. */
export function selectRegulation(regulations, now = new Date()) {
	const time = now.getTime();
	const current = regulations.filter(
		(regulation) =>
			new Date(regulation.startsAt).getTime() <= time &&
			time < new Date(regulation.endsAt).getTime()
	);
	if (current.length !== 1)
		throw new Error(
			current.length
				? `Several regulations claim to be in force: ${current.map((regulation) => regulation.id).join(', ')}.`
				: `No listed regulation notice is in force at ${now.toISOString()}.`
		);
	const upcoming = regulations
		.filter((regulation) => new Date(regulation.startsAt).getTime() > time)
		.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
	return { current: current[0], upcoming };
}

export function extractEligible(html) {
	const match = html.match(/const pokemons = (\[.*?\]);const noPrefix/s);
	if (!match) throw new Error('Official eligibility array was not found.');
	const rows = JSON.parse(match[1]);
	if (!Array.isArray(rows) || rows.length < 100)
		throw new Error(`Implausible eligible roster size: ${rows.length}.`);
	const parsed = rows.map(([formId, enabled, name]) => ({ formId, enabled, name }));
	// Every row seen so far is enabled (1). What any other value means is unknown, so fail
	// closed rather than guess whether such a form is eligible.
	const unexpected = parsed.filter((row) => row.enabled !== 1);
	if (unexpected.length)
		throw new Error(
			`Unexpected eligibility flag on ${unexpected.map((row) => `${row.formId} (${row.enabled})`).join(', ')}.`
		);
	const malformed = parsed.filter(
		(row) => !/^\d{4}-\d{3}$/.test(String(row.formId)) || typeof row.name !== 'string'
	);
	if (malformed.length)
		throw new Error(`Malformed eligibility rows: ${JSON.stringify(malformed.slice(0, 3))}.`);
	return parsed;
}

function expectedFormShowdownId(candidates, formIndex) {
	if (!candidates.length) return null;
	const base = dex.species.get(candidates[0].species.baseSpecies);
	const forme = base.formeOrder?.[formIndex];
	if (!forme) return null;
	return base.cosmeticFormes?.includes(forme) ? base.id : dex.species.get(forme).id;
}

export function matchRoster(official, index) {
	const byNumber = new Map();
	for (const entry of index.pokemon) {
		// Entries still without a Showdown ID after withResolvedShowdownIds can't be
		// reconciled (and @pkmn/dex throws on them).
		if (!entry.showdownId) continue;
		if (
			[...byNumber.values()].some((candidates) =>
				candidates.some((candidate) => candidate.entry.showdownId === entry.showdownId)
			)
		)
			continue;
		const species = dex.species.get(entry.showdownId);
		if (!species.exists) continue;
		const candidates = byNumber.get(species.num) ?? [];
		candidates.push({ entry, species });
		byNumber.set(species.num, candidates);
	}
	const used = new Set();
	const unmatched = [];
	const eligiblePokemon = official.map((row) => {
		const number = Number(row.formId.slice(0, 4));
		const formIndex = Number(row.formId.slice(5));
		let candidates = (byNumber.get(number) ?? []).filter(
			({ entry }) => !used.has(entry.showdownId)
		);
		// Showdown's formeOrder lists a species' formes in the game's form-index order (the
		// official "-00n" suffix), and agrees for every multi-form species seen so far. It
		// decides the form when it has one: official names alone can't ("Maushold" is
		// 0925-001, Family of Four; "Squawkabilly" is both -000 and -002). Cosmetic formes
		// share the base's battle data, so they resolve to the base ID.
		const expectedId = expectedFormShowdownId(candidates, formIndex);
		if (expectedId) {
			candidates = candidates.filter(({ species }) => species.id === expectedId);
			if (!candidates.length) {
				unmatched.push({ ...row, reason: `Battle Data has no ${expectedId} entry` });
				return null;
			}
		}
		if (!candidates.length) {
			unmatched.push(row);
			return null;
		}
		const ranked = candidates
			.map((candidate) => ({
				...candidate,
				// A "Form <n>" entry names the same in-game form index as the official "-00n"
				// suffix — an exact match outranks any name similarity (the official name for
				// Eternal Floette is just "Floette").
				score:
					(candidate.entry.formIndex === formIndex ? 100 : 0) +
					Math.max(
						similarity(row.name, candidate.entry.name),
						similarity(row.name, candidate.species.name)
					)
			}))
			.sort((a, b) => b.score - a.score);
		if (ranked.length > 1 && ranked[0].score === ranked[1].score) {
			const base = row.formId.endsWith('-000')
				? ranked.find((candidate) => !candidate.species.forme)
				: undefined;
			if (base) ranked.unshift(ranked.splice(ranked.indexOf(base), 1)[0]);
			else throw new Error(`Ambiguous Battle Data match for ${row.formId} ${row.name}.`);
		}
		const { entry } = ranked[0];
		used.add(entry.showdownId);
		// The app joins Battle Data's index on showdownId; for IDs resolved here it has
		// nothing to join on, so record the Battle Data name it can match instead.
		return {
			formId: row.formId,
			name: row.name,
			showdownId: entry.showdownId,
			...(entry.showdownIdResolved ? { battleDataName: entry.name } : {})
		};
	});
	return { eligiblePokemon: eligiblePokemon.filter(Boolean), unmatched };
}

export function megaRules(index, eligibleIds) {
	const rules = [];
	for (const pokemon of index.pokemon) {
		if (!eligibleIds.has(pokemon.showdownId)) continue;
		const forms = pokemon.summary?.forms ?? [];
		for (const form of forms.filter((entry) => String(entry.form_kind).startsWith('Mega'))) {
			const itemNames = pokemon.summary?.battleSummary?.Current?.Doubles?.values?.held_item ?? [];
			const suffix = form.form_name.match(/ ([xyz])$/i);
			const expected = suffix ? ` ${suffix[1].toLowerCase()}` : '';
			// Mega Stones are named "<Species>ite" ("Mawilite") or "<Species>ite X"/"Y"/"Z" for
			// multi-mega species ("Charizardite X", "Absolite Z") — match on that suffix, not on
			// "ite" appearing anywhere in the name (which false-matches e.g. "White Herb").
			const looksLikeStone = (name) => {
				const lower = name.toLowerCase().trim();
				const base = expected ? lower.slice(0, -expected.length) : lower;
				return (!expected || lower.endsWith(expected)) && base.endsWith('ite');
			};
			const observed = itemNames.find(looksLikeStone) ?? '';
			const primaryKind = String(pokemon.summary?.primary?.form_kind ?? 'Base');
			if (!observed && primaryKind !== 'Base') continue;
			const stone = normalizeHeldItem(observed);
			if (!stone)
				throw new Error(`No Mega Stone mapping for ${pokemon.showdownId} ${form.form_name}.`);
			rules.push({ baseShowdownId: pokemon.showdownId, megaName: form.form_name, stone });
		}
	}
	return rules;
}

async function fetchText(url) {
	const response = await fetch(url, {
		headers: { 'user-agent': 'PokemonChampionsTeamBuilderAssistant/1.0' }
	});
	if (!response.ok) throw new Error(`${url} returned ${response.status}.`);
	return response.text();
}

async function loadRegulations() {
	const noticeUrls = NOTICE_URL_OVERRIDE
		? [NOTICE_URL_OVERRIDE]
		: regulationNotices(JSON.parse(await fetchText(NEWS_FEED_URL))).map((notice) => notice.url);
	if (!noticeUrls.length)
		throw new Error('The official news feed lists no current regulation notice.');
	return Promise.all(
		noticeUrls.map(async (url) => {
			const html = await fetchText(url);
			try {
				return { ...parseNotice(html), noticeUrl: url, noticeHtml: html };
			} catch (error) {
				throw new Error(`${url}: ${error instanceof Error ? error.message : error}`, {
					cause: error
				});
			}
		})
	);
}

async function main() {
	const { current: regulation, upcoming } = selectRegulation(await loadRegulations());
	const noticeHtml = regulation.noticeHtml;
	// The manifest's rules below are fixed; fail if the notice stops stating the ones that
	// aren't otherwise checked, rather than publish rules that no longer apply.
	for (const text of ['only one time per battle'])
		if (!noticeHtml.includes(text))
			throw new Error(`The ${regulation.id} notice no longer says "${text}"; review the rules.`);
	const [eligibleHtml, apiText] = await Promise.all([
		fetchText(regulation.eligibleUrl),
		fetchText(API_URL)
	]);
	const index = withResolvedShowdownIds(JSON.parse(apiText));
	const official = extractEligible(eligibleHtml);
	const { eligiblePokemon, unmatched } = matchRoster(official, index);
	// A handful of forms Battle Data hasn't (reliably) mapped yet are left out and reported;
	// many more than that means something is wrong with the source data, so fail closed.
	if (unmatched.length > 10)
		throw new Error(`Too many official forms without a Battle Data match: ${unmatched.length}.`);
	const ids = new Set(eligiblePokemon.map((entry) => entry.showdownId));
	if (ids.size !== eligiblePokemon.length) throw new Error('Duplicate Showdown IDs were produced.');

	const sourceHashes = { notice: hash(noticeHtml), eligiblePokemon: hash(eligibleHtml) };
	let previous;
	try {
		previous = JSON.parse(await readFile(OUTPUT, 'utf8'));
	} catch {
		previous = null;
	}
	const unchangedSources =
		previous?.sourceHashes?.notice === sourceHashes.notice &&
		previous?.sourceHashes?.eligiblePokemon === sourceHashes.eligiblePokemon;
	const manifest = {
		schemaVersion: 1,
		id: regulation.id,
		title: `Regulation Set ${regulation.id}`,
		startsAt: regulation.startsAt,
		endsAt: regulation.endsAt,
		verifiedAt: unchangedSources ? previous.verifiedAt : new Date().toISOString(),
		sources: { notice: regulation.noticeUrl, eligiblePokemon: regulation.eligibleUrl },
		sourceHashes,
		formats: {
			Singles: { minimumTeamSize: 3, maximumTeamSize: 6, bringSize: 3 },
			Doubles: { minimumTeamSize: 4, maximumTeamSize: 6, bringSize: 4 }
		},
		rules: {
			speciesClause: true,
			itemClause: true,
			maximumMegaEvolutions: 1,
			maximumStatPointsPerStat: 32,
			maximumTotalStatPoints: 66
		},
		eligiblePokemon,
		megaEvolutions: megaRules(index, ids)
	};

	if (manifest.megaEvolutions.length < 20)
		throw new Error(`Implausible Mega roster size: ${manifest.megaEvolutions.length}.`);

	await mkdir(dirname(OUTPUT), { recursive: true });
	await mkdir(dirname(REPORT), { recursive: true });
	await writeFile(OUTPUT, `${JSON.stringify(manifest, null, 2)}\n`);
	const moveNames = [
		...new Set(index.pokemon.flatMap((pokemon) => pokemon.learnableMoveNames ?? []))
	].sort();
	const moveMetadata = Object.fromEntries(
		moveNames.map((name) => {
			const move = dex.moves.get(name);
			return [
				name,
				{
					type: move.exists ? move.type : 'Unknown',
					category: move.exists ? move.category : 'Status',
					power: move.exists ? move.basePower : 0,
					// Showdown represents "never misses" moves (e.g. Swift, Aerial Ace) as
					// `true` rather than a percentage — normalise that to 100 here so
					// consumers can treat accuracy as a plain 0-100 number throughout.
					accuracy: move.exists ? (move.accuracy === true ? 100 : move.accuracy) : 0,
					description: move.exists
						? move.shortDesc || move.desc || 'Description unavailable.'
						: 'Description unavailable.'
				}
			];
		})
	);
	await writeFile(MOVE_OUTPUT, `${JSON.stringify(moveMetadata, null, 2)}\n`);
	const abilityNames = [
		...new Set(
			index.pokemon.flatMap((pokemon) => {
				const summary = pokemon.summary ?? {};
				return [summary.primary, ...(summary.forms ?? [])].flatMap((form) =>
					splitNames(form?.abilities)
				);
			})
		)
	].sort();
	const abilityMetadata = Object.fromEntries(
		abilityNames.map((name) => {
			const ability = dex.abilities.get(name);
			return [
				name,
				{
					description: ability.exists
						? ability.shortDesc || ability.desc || 'Description unavailable.'
						: 'Description unavailable.'
				}
			];
		})
	);
	await writeFile(ABILITY_OUTPUT, `${JSON.stringify(abilityMetadata, null, 2)}\n`);
	const heldItems = [
		...new Set(
			index.pokemon.flatMap((pokemon) =>
				['Singles', 'Doubles'].flatMap((format) =>
					(pokemon.summary?.battleSummary?.Current?.[format]?.values?.held_item ?? []).map(
						normalizeHeldItem
					)
				)
			)
		)
	].sort();
	await writeFile(ITEM_OUTPUT, `${JSON.stringify(heldItems, null, 2)}\n`);
	const unmatchedReport = unmatched.length
		? `\n## Left out: no reliable Battle Data match\n\n${unmatched.map((row) => `- ${row.formId} ${row.name}${row.reason ? ` (${row.reason})` : ''}`).join('\n')}\n`
		: '';
	const upcomingReport = upcoming.length
		? `\n## Announced, not yet in force\n\n${upcoming.map((next) => `- ${next.id} from ${next.startsAt} (${next.noticeUrl})`).join('\n')}\n`
		: '';
	const collisionReport = index.collisions.length
		? `\n## Battle Data entries claiming the same form\n\n${index.collisions
				.map(
					(collision) =>
						`- ${collision.showdownId}: ${collision.entries.join(' / ')} → ${collision.kept ? `kept "${collision.kept}"` : 'both have current data, neither used'}`
				)
				.join('\n')}\n`
		: '';
	await writeFile(
		REPORT,
		`# Regulation validation\n\n- Regulation: ${manifest.id}\n- Eligible forms: ${eligiblePokemon.length} of ${official.length}\n- Mega forms: ${manifest.megaEvolutions.length}\n- Resolved moves: ${moveNames.length}\n- Resolved abilities: ${abilityNames.length}\n- Reviewed held items: ${heldItems.length}\n- Verified: ${manifest.verifiedAt}\n${upcomingReport}${unmatchedReport}${collisionReport}`
	);
	for (const row of unmatched)
		console.warn(
			`Left out (no reliable Battle Data match): ${row.formId} ${row.name}${row.reason ? ` (${row.reason})` : ''}`
		);
	for (const next of upcoming) console.log(`Announced: ${next.id} from ${next.startsAt}.`);
	console.log(
		`Validated ${manifest.id}: ${eligiblePokemon.length} forms, ${manifest.megaEvolutions.length} Mega forms.`
	);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch((error) => {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	});
}
