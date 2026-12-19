import { describe, expect, it } from 'vitest';
import {
	extractEligible,
	matchRoster,
	megaRules,
	parseNotice,
	parseNoticeDate,
	regulationNotices,
	resolveFormShowdownId,
	selectRegulation,
	similarity,
	splitNames,
	withResolvedShowdownIds
} from './update-regulation.mjs';

describe('regulation source parser', () => {
	it('extracts a plausible embedded official roster', () => {
		const rows = Array.from({ length: 100 }, (_, index) => [
			`${String(index + 1).padStart(4, '0')}-000`,
			1,
			`Pokémon ${index + 1}`
		]);
		const parsed = extractEligible(
			`<script>const pokemons = ${JSON.stringify(rows)};const noPrefix = [];</script>`
		);
		expect(parsed).toHaveLength(100);
		expect(parsed[0]).toEqual({ formId: '0001-000', enabled: 1, name: 'Pokémon 1' });
	});

	it('fails closed when the official array is missing or implausibly small', () => {
		expect(() => extractEligible('<html></html>')).toThrow('was not found');
		expect(() =>
			extractEligible('<script>const pokemons = [];const noPrefix = [];</script>')
		).toThrow('Implausible');
	});

	it('normalises regional-form wording during reconciliation', () => {
		expect(similarity('Alolan Ninetales Form', 'Ninetales-Alola')).toBeGreaterThan(0);
	});

	it('matches "(Male)" to the unsuffixed Showdown base form, not the "-F" forme', () => {
		expect(similarity('Meowstic (Male)', 'Meowstic')).toBeGreaterThan(
			similarity('Meowstic (Male)', 'Meowstic-F')
		);
		expect(similarity('Meowstic (Female)', 'Meowstic-F')).toBeGreaterThan(
			similarity('Meowstic (Female)', 'Meowstic')
		);
	});

	it('splits pipe-delimited and array ability values into individual names', () => {
		expect(splitNames('Hyper Cutter|Intimidate|Sheer Force')).toEqual([
			'Hyper Cutter',
			'Intimidate',
			'Sheer Force'
		]);
		expect(splitNames(['Huge Power', 'Mold Breaker|Sand Force'])).toEqual([
			'Huge Power',
			'Mold Breaker',
			'Sand Force'
		]);
	});
});

describe('mega stone detection', () => {
	function pokemonFixture(showdownId, heldItems) {
		return {
			showdownId,
			summary: {
				primary: { form_kind: 'Base' },
				forms: [{ form_kind: 'Mega', form_name: 'Mega Mawile' }],
				battleSummary: { Current: { Doubles: { values: { held_item: heldItems } } } }
			}
		};
	}

	it('picks the ranked item that is actually the Mega Stone', () => {
		const index = { pokemon: [pokemonFixture('mawile', ['Life Orb', 'Mawilite', 'Sitrus Berry'])] };
		expect(megaRules(index, new Set(['mawile']))).toEqual([
			{ baseShowdownId: 'mawile', megaName: 'Mega Mawile', stone: 'Mawilite' }
		]);
	});

	it('does not mistake an unrelated item merely containing "ite" for the Mega Stone', () => {
		// "White Herb" contains the substring "ite" but doesn't end with it — a naive
		// /ite/i.test() match would pick this over the real stone ranked below it.
		const index = {
			pokemon: [pokemonFixture('mawile', ['White Herb', 'Mawilite', 'Sitrus Berry'])]
		};
		expect(megaRules(index, new Set(['mawile']))).toEqual([
			{ baseShowdownId: 'mawile', megaName: 'Mega Mawile', stone: 'Mawilite' }
		]);
	});

	it('maps a "Z" Mega to its Z stone rather than the plain stone', () => {
		const index = {
			pokemon: [
				{
					showdownId: 'absol',
					summary: {
						primary: { form_kind: 'Base' },
						forms: [
							{ form_kind: 'Mega', form_name: 'Mega Absol' },
							{ form_kind: 'Mega', form_name: 'Mega Absol Z' }
						],
						battleSummary: {
							Current: { Doubles: { values: { held_item: ['Absolite Z', 'Absolite'] } } }
						}
					}
				}
			]
		};
		expect(megaRules(index, new Set(['absol']))).toEqual([
			{ baseShowdownId: 'absol', megaName: 'Mega Absol', stone: 'Absolite' },
			{ baseShowdownId: 'absol', megaName: 'Mega Absol Z', stone: 'Absolite Z' }
		]);
	});
});

describe('roster reconciliation', () => {
	it('ignores Battle Data entries without a Showdown ID', () => {
		const index = {
			pokemon: [
				{ name: 'Tauros Form 1', showdownId: null },
				{ name: 'Tauros', showdownId: 'tauros' }
			]
		};
		expect(matchRoster([{ formId: '0128-000', name: 'Tauros' }], index).eligiblePokemon).toEqual([
			{ formId: '0128-000', name: 'Tauros', showdownId: 'tauros' }
		]);
	});

	it('matches a non-base form index to a forme, not the bare base entry with the same name', () => {
		const index = {
			pokemon: [
				{ name: 'Maushold', showdownId: 'maushold' },
				{ name: 'Maushold-Four', showdownId: 'mausholdfour' }
			]
		};
		expect(matchRoster([{ formId: '0925-001', name: 'Maushold' }], index).eligiblePokemon).toEqual([
			{ formId: '0925-001', name: 'Maushold', showdownId: 'mausholdfour' }
		]);
	});

	it('resolves unmapped "<Species> Form <n>" entries via Showdown forme order', () => {
		expect(resolveFormShowdownId('Persian Form 1')).toBe('persianalola');
		expect(resolveFormShowdownId('Tauros Form 1')).toBe('taurospaldeacombat');
		expect(resolveFormShowdownId('Floette Form 5')).toBe('floetteeternal');
		expect(resolveFormShowdownId('Persian Form 9')).toBeNull();
		expect(resolveFormShowdownId('Persian')).toBeNull();
	});

	it('matches a resolved form and records its Battle Data name for the app join', () => {
		const index = withResolvedShowdownIds({
			pokemon: [
				{ name: 'Persian', showdownId: 'persian' },
				{ name: 'Persian Form 1', showdownId: null }
			]
		});
		expect(
			matchRoster(
				[
					{ formId: '0053-000', name: 'Persian' },
					{ formId: '0053-001', name: 'Persian (Alolan Form)' }
				],
				index
			).eligiblePokemon
		).toEqual([
			{ formId: '0053-000', name: 'Persian', showdownId: 'persian' },
			{
				formId: '0053-001',
				name: 'Persian (Alolan Form)',
				showdownId: 'persianalola',
				battleDataName: 'Persian Form 1'
			}
		]);
	});

	const current = [{ season: 'Current' }];
	const stale = [{ season: 'M5' }];

	it('prefers the colliding entry that still has Current-season data', () => {
		const index = withResolvedShowdownIds({
			pokemon: [
				{ name: 'Tauros', showdownId: 'tauros', battleDataCsvs: current },
				{
					name: 'Paldean Tauros Combat Breed',
					showdownId: 'taurospaldeacombat',
					battleDataCsvs: stale
				},
				{ name: 'Tauros Form 1', showdownId: null, battleDataCsvs: current }
			]
		});
		expect(index.collisions).toEqual([
			{
				showdownId: 'taurospaldeacombat',
				entries: ['Paldean Tauros Combat Breed', 'Tauros Form 1'],
				kept: 'Tauros Form 1'
			}
		]);
		const { eligiblePokemon, unmatched } = matchRoster(
			[
				{ formId: '0128-000', name: 'Tauros' },
				{ formId: '0128-001', name: 'Tauros (Paldean Form (Combat Breed))' }
			],
			index
		);
		expect(unmatched).toEqual([]);
		expect(eligiblePokemon[1]).toEqual({
			formId: '0128-001',
			name: 'Tauros (Paldean Form (Combat Breed))',
			showdownId: 'taurospaldeacombat',
			battleDataName: 'Tauros Form 1'
		});
	});

	it('drops both colliding entries when both have current data, reporting the rows as unmatched', () => {
		const index = withResolvedShowdownIds({
			pokemon: [
				{ name: 'Alolan Persian', showdownId: 'persianalola', battleDataCsvs: current },
				{ name: 'Persian Form 1', showdownId: null, battleDataCsvs: current }
			]
		});
		expect(index.collisions[0].kept).toBeNull();
		const rows = [
			{ formId: '0053-000', name: 'Persian' },
			{ formId: '0053-001', name: 'Persian (Alolan Form)' }
		];
		expect(matchRoster(rows, index)).toEqual({ eligiblePokemon: [], unmatched: rows });
	});

	it('matches a "Form <n>" entry to the official row with the same form index', () => {
		// The official name for Eternal Floette is just "Floette", which would otherwise
		// out-score "Floette Form 5" in favour of the stale labelled entry.
		const index = withResolvedShowdownIds({
			pokemon: [
				{ name: 'Floette', showdownId: 'floette', battleDataCsvs: stale },
				{ name: 'Floette Form 5', showdownId: null, battleDataCsvs: current }
			]
		});
		expect(matchRoster([{ formId: '0670-005', name: 'Floette' }], index).eligiblePokemon).toEqual([
			{
				formId: '0670-005',
				name: 'Floette',
				showdownId: 'floetteeternal',
				battleDataName: 'Floette Form 5'
			}
		]);
	});
});

// Markup as the official notice renders it (page 878, Regulation Set M-D).
function notice({
	id = 'M-D',
	duration = 'Wednesday, December 2, 2026, at 02:00 UTC to Wednesday, March 3, 2027, at 01:59 UTC',
	links = ['rs179440087330payxlf']
} = {}) {
	return `<div class="article-title">Regulation Set ${id} (Updated December 2)</div>
      <hr>
      <div class="article-body">
        Announcing Regulation Set ${id} for Ranked Battles!<br /> <br /> <h1>Regulation Set ${id} Duration</h1> ${duration}<br /> <br /> <h2>Eligible Pokémon</h2>${links
					.map(
						(event) =>
							`<a class="btn-link" href="https://web-view.app.pokemonchampions.jp/battle/pages/events/${event}/en/pokemon.html">Eligible Pokémon</a><a class="btn-link" href="https://web-view.app.pokemonchampions.jp/battle/pages/events/${event}/en/item.html">Eligible Held Items</a>`
					)
					.join('')} Duplicate held items are not allowed.`;
}

describe('regulation notice discovery', () => {
	const now = new Date('2026-12-19T00:00:00Z');
	const feed = {
		data: [
			{
				id: '889',
				infoKind: 15,
				title: 'The 2027 Global Challenge III & IV Special Roster',
				link: 'page/889.html',
				endAt: '1798423199'
			},
			{
				id: '878',
				infoKind: 12,
				title: 'Regulation Set M-D (Updated December 2)',
				link: 'page/878.html',
				endAt: '1804039199'
			},
			{
				id: '816',
				infoKind: 12,
				title: 'Regulation Set M-C (Updated on September 9)',
				link: 'page/816.html',
				endAt: '1796176799'
			},
			{
				id: '900',
				infoKind: 12,
				title: 'What Are Regulations?',
				link: 'page/900.html',
				endAt: '1804039199'
			}
		]
	};

	it('lists only regulation notices the feed still shows, as absolute URLs', () => {
		expect(regulationNotices(feed, now)).toEqual([
			{ id: 'M-D', url: 'https://champions-news.pokemon-home.com/en/page/878.html' }
		]);
	});

	it('fails closed on a feed without a data array', () => {
		expect(() => regulationNotices({}, now)).toThrow('no data array');
	});

	it('reads the id, UTC duration and the single eligibility link from a notice', () => {
		expect(parseNotice(notice())).toEqual({
			id: 'M-D',
			startsAt: '2026-12-02T02:00:00.000Z',
			endsAt: '2027-03-03T01:59:00.000Z',
			eligibleUrl:
				'https://web-view.app.pokemonchampions.jp/battle/pages/events/rs179440087330payxlf/en/pokemon.html'
		});
	});

	it('fails closed on a notice it cannot read unambiguously', () => {
		expect(() => parseNotice('<html></html>')).toThrow('article title');
		expect(() => parseNotice(notice({ duration: 'From early December' }))).toThrow(
			'recognisable duration'
		);
		expect(() => parseNotice(notice({ links: [] }))).toThrow('links 0 eligible');
		expect(() => parseNotice(notice({ links: ['rsone', 'rstwo'] }))).toThrow('links 2 eligible');
		expect(() => parseNotice(notice().replace('Duplicate held items', ''))).toThrow(
			'duplicate held item'
		);
		expect(() =>
			parseNotice(
				notice({
					duration:
						'Wednesday, March 3, 2027, at 01:59 UTC to Wednesday, December 2, 2026, at 02:00 UTC'
				})
			)
		).toThrow('ends before it starts');
	});

	it('parses notice dates as UTC and rejects anything else', () => {
		expect(parseNoticeDate(' Wednesday, September 9, 2026, at 02:00 UTC ')).toBe(
			'2026-09-09T02:00:00.000Z'
		);
		expect(() => parseNoticeDate('Wednesday, Septober 9, 2026, at 02:00 UTC')).toThrow();
		expect(() => parseNoticeDate('Wednesday, September 9, 2026, at 02:00 JST')).toThrow();
	});

	it('picks the regulation in force and reports the one announced after it', () => {
		const md = {
			id: 'M-D',
			startsAt: '2026-12-02T02:00:00.000Z',
			endsAt: '2027-03-03T01:59:00.000Z'
		};
		const me = {
			id: 'M-E',
			startsAt: '2027-03-03T02:00:00.000Z',
			endsAt: '2027-06-02T01:59:00.000Z'
		};
		expect(selectRegulation([me, md], now)).toEqual({ current: md, upcoming: [me] });
		expect(selectRegulation([me, md], new Date('2027-03-03T02:00:00Z'))).toEqual({
			current: me,
			upcoming: []
		});
	});

	it('fails closed when no regulation, or more than one, is in force', () => {
		const md = {
			id: 'M-D',
			startsAt: '2026-12-02T02:00:00.000Z',
			endsAt: '2027-03-03T01:59:00.000Z'
		};
		expect(() => selectRegulation([md], new Date('2027-03-03T01:59:00Z'))).toThrow(
			'No listed regulation'
		);
		expect(() => selectRegulation([md, { ...md, id: 'M-X' }], now)).toThrow('Several');
	});

	it('fails closed on an eligibility flag other than 1', () => {
		const rows = Array.from({ length: 100 }, (_, index) => [
			`${String(index + 1).padStart(4, '0')}-000`,
			index === 3 ? 0 : 1,
			`Pokémon ${index + 1}`
		]);
		expect(() =>
			extractEligible(
				`<script>const pokemons = ${JSON.stringify(rows)};const noPrefix = [];</script>`
			)
		).toThrow('Unexpected eligibility flag on 0004-000 (0)');
	});
});

describe('form index reconciliation', () => {
	it('uses the form index where the official names are identical', () => {
		const index = {
			pokemon: [
				{ name: 'Squawkabilly', showdownId: 'squawkabilly' },
				{ name: 'Squawkabilly-Blue', showdownId: 'squawkabillyblue' },
				{ name: 'Squawkabilly-Yellow', showdownId: 'squawkabillyyellow' }
			]
		};
		expect(
			matchRoster(
				[
					{ formId: '0931-002', name: 'Squawkabilly' },
					{ formId: '0931-000', name: 'Squawkabilly' }
				],
				index
			).eligiblePokemon.map((entry) => entry.showdownId)
		).toEqual(['squawkabillyyellow', 'squawkabilly']);
	});

	it('maps a cosmetic form to the base entry that carries its battle data', () => {
		const index = { pokemon: [{ name: 'Gastrodon', showdownId: 'gastrodon' }] };
		expect(
			matchRoster([{ formId: '0423-001', name: 'Gastrodon (East Sea)' }], index).eligiblePokemon
		).toEqual([{ formId: '0423-001', name: 'Gastrodon (East Sea)', showdownId: 'gastrodon' }]);
	});

	it('leaves a form out, with the reason, rather than use the wrong form', () => {
		const index = { pokemon: [{ name: 'Maushold', showdownId: 'maushold' }] };
		expect(matchRoster([{ formId: '0925-001', name: 'Maushold' }], index)).toEqual({
			eligiblePokemon: [],
			unmatched: [
				{ formId: '0925-001', name: 'Maushold', reason: 'Battle Data has no mausholdfour entry' }
			]
		});
	});
});
