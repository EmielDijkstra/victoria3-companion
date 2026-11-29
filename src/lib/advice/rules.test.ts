import { describe, expect, it } from 'vitest';
import { belgium } from './fixtures';
import { adviseFor, type Advice } from './rules';

const ids = (advice: Advice[]) => advice.map((a) => a.id);
const find = <T extends Advice['id']>(advice: Advice[], id: T) =>
	advice.find((a) => a.id === id) as Extract<Advice, { id: T }> | undefined;

describe('adviseFor: the Belgium test set from spike S5', () => {
	const advice = adviseFor(belgium());

	it('puts the paused construction first', () => {
		expect(advice[0]).toMatchObject({ id: 'construction-paused', queued: 2, costPerWeek: 11277 });
	});

	it('suggests paper mills in Flanders, not in Gelre', () => {
		expect(find(advice, 'expand-best')).toMatchObject({
			building: 'paper_mill',
			good: 'paper',
			vsBasePct: 56,
			targetState: 'flanders',
			unemployed: 99192,
			queuedElsewhere: ['gelre']
		});
	});

	it('asks for patience with the new explosives factory', () => {
		expect(find(advice, 'be-patient')).toMatchObject({
			building: 'explosives_factory',
			staffingPct: 3
		});
	});

	it('suggests lowering taxes last, as something to consider', () => {
		expect(advice.at(-1)).toMatchObject({ id: 'lower-tax', taxLevel: 'very_high' });
	});

	it('warns about debt, government inputs and construction capacity', () => {
		expect(ids(advice)).toEqual(
			expect.arrayContaining(['debt-high', 'government-inputs', 'more-construction'])
		);
		expect(find(advice, 'debt-high')?.level).toBe('warn');
	});

	it('does not flag barracks (not a producer) or the powerless trade unions', () => {
		expect(ids(advice)).not.toContain('losing-building');
		expect(ids(advice)).not.toContain('angry-ig');
	});

	it('ranks urgent, then warnings, then smart, patience and consider', () => {
		const order = ['urgent', 'warn', 'smart', 'patience', 'consider'];
		const ranks = advice.map((a) => order.indexOf(a.level));
		expect(ranks).toEqual([...ranks].sort((x, y) => x - y));
	});
});

describe('adviseFor: other situations', () => {
	it('gives an urgent deficit advice instead of the debt warning', () => {
		const advice = adviseFor(
			belgium((s) => {
				s.economy.weeklyBalance = -4000;
				s.budget!.weeksToCreditLimit = 30;
			})
		);
		expect(find(advice, 'deficit')).toMatchObject({ level: 'urgent', balance: -4000 });
		expect(ids(advice)).not.toContain('debt-high');
		expect(ids(advice)).not.toContain('lower-tax'); // no room in the budget
	});

	it('asks for patience with a deficit from construction when the Credit Limit is far away', () => {
		const advice = adviseFor(
			belgium((s) => {
				s.economy.weeklyBalance = -4000;
				s.budget!.weeksToCreditLimit = 210;
			})
		);
		expect(find(advice, 'deficit')?.level).toBe('patience');
	});

	it('only expands a mine where the player already has one', () => {
		const advice = adviseFor(
			belgium((s) => {
				s.buildings.unshift({
					type: 'iron_mine',
					state: 'wallonia',
					levels: 9,
					staffingPct: 100,
					profitPerWeek: 9000,
					profitPerLevel: 1000,
					inputShortagePct: 0
				});
				s.prices!.unshift({ good: 'iron', price: 53.5, base: 40, vsBasePct: 34 });
			})
		);
		expect(find(advice, 'expand-best')).toMatchObject({
			building: 'iron_mine',
			targetState: 'wallonia'
		});
	});

	it('makes high debt urgent from 75% of the credit limit', () => {
		const advice = adviseFor(belgium((s) => (s.economy.debtPct = 80)));
		expect(find(advice, 'debt-high')?.level).toBe('urgent');
	});

	it('flags a staffed producer that loses money', () => {
		const advice = adviseFor(
			belgium((s) => {
				s.buildings.push({
					type: 'textile_mill',
					state: 'flanders',
					levels: 4,
					staffingPct: 90,
					profitPerWeek: -500,
					profitPerLevel: -125,
					inputShortagePct: 30
				});
			})
		);
		expect(find(advice, 'losing-building')).toMatchObject({
			building: 'textile_mill',
			loss: 500,
			inputShortagePct: 30
		});
	});

	it('warns about an angry, powerful interest group', () => {
		const advice = adviseFor(
			belgium((s) =>
				s.interestGroups.push({
					group: 'landowners',
					approval: -7,
					cloutPct: 15.1,
					influence: 'neutral'
				})
			)
		);
		expect(find(advice, 'angry-ig')).toMatchObject({ group: 'landowners', approval: -7 });
	});

	it('falls back to an unemployment advice when nothing scarce is produced', () => {
		const advice = adviseFor(belgium((s) => (s.prices = null)));
		expect(ids(advice)).not.toContain('expand-best');
		expect(find(advice, 'unemployment')).toMatchObject({
			targetState: 'flanders',
			stateUnemployed: 99192
		});
	});

	it('gives no construction advice when nothing is paused', () => {
		const advice = adviseFor(belgium((s) => (s.construction.paused = false)));
		expect(ids(advice)).not.toContain('construction-paused');
	});

	it('names what the private investors wait for', () => {
		const more = adviseFor(belgium()).find((a) => a.id === 'more-construction');
		expect(more && 'waitingFor' in more && more.waitingFor).toEqual([
			'company_headquarter',
			'financial_district',
			'paper_mill'
		]);
	});

	it('suggests new production methods, the most building levels first', () => {
		const pm = adviseFor(belgium()).find((a) => a.id === 'new-production-methods');
		expect(pm && 'methods' in pm && pm.methods.map((m) => m.name)).toEqual([
			'Bessemer Process',
			'Rifles'
		]);
		expect(ids(adviseFor(belgium((s) => (s.newProductionMethods = []))))).not.toContain(
			'new-production-methods'
		);
	});

	it('sees a full Trade Capacity and names the dear imports', () => {
		const full = adviseFor(belgium()).find((a) => a.id === 'trade-capacity-full');
		expect(full && 'states' in full && full.states.map((x) => x.state)).toEqual([
			'flanders',
			'wallonia'
		]);
		expect(full && 'dearImports' in full && full.dearImports).toEqual(['tobacco', 'fabric']);
	});

	it('flags an import subsidy on a good the player exports', () => {
		const sub = adviseFor(belgium()).find((a) => a.id === 'subsidized-export');
		expect(sub && 'goods' in sub && sub.goods).toEqual([
			{ good: 'paper', net: 6, policy: 'high_subventions' }
		]);
	});

	it('does not count "no tariffs or subventions" as a subsidy', () => {
		const advice = adviseFor(
			belgium((s) => {
				s.trade!.goods.find((g) => g.good === 'paper')!.importPolicy = 'no_tariffs_or_subventions';
			})
		);
		expect(ids(advice)).not.toContain('subsidized-export');
	});

	it('suggests making more of a dear good the player imports and makes', () => {
		const advice = adviseFor(
			belgium((s) => {
				const fabric = s.trade!.goods.find((g) => g.good === 'fabric')!;
				fabric.localPrice = 26;
			})
		).find((a) => a.id === 'import-what-you-make');
		expect(advice).toMatchObject({ good: 'fabric', imported: 19, produced: 310, vsBasePct: 30 });
		// Not when the price is close to the base price
		expect(ids(adviseFor(belgium()))).not.toContain('import-what-you-make');
	});

	it('suggests the law with the largest gain in support, with who is for and against', () => {
		const law = adviseFor(belgium()).find((a) => a.id === 'law-with-support');
		expect(law).toMatchObject({
			law: 'Dedicated Police Force',
			groupName: 'Policing',
			current: 'Local Police Force',
			for: [
				{ name: 'Petite Bourgeoisie', cloutPct: 25.5, strong: true },
				{ name: 'Armed Forces', cloutPct: 8.8, strong: true }
			],
			against: []
		});
	});

	it('suggests no law when the difference in support is small', () => {
		const advice = adviseFor(
			belgium((s) => {
				for (const g of s.laws!) for (const o of g.options) o.support = g.activeSupport + 0.1;
			})
		);
		expect(ids(advice)).not.toContain('law-with-support');
	});

	it('warns when a basic need is expensive, naming its dearest goods', () => {
		const need = adviseFor(belgium()).find((a) => a.id === 'dear-basic-needs');
		expect(need).toMatchObject({
			need: 'Basic Food',
			vsBasePct: 31,
			goods: [
				{ good: 'meat', vsBasePct: 40 },
				{ good: 'grain', vsBasePct: 25 }
			]
		});
		const cheap = adviseFor(belgium((s) => (s.people!.needs[0].vsBasePct = 10)));
		expect(ids(cheap)).not.toContain('dear-basic-needs');
	});

	it('points at a half-empty building next to unemployed people', () => {
		expect(adviseFor(belgium()).find((a) => a.id === 'understaffed')).toMatchObject({
			building: 'livestock_ranch',
			buildingState: 'gelre',
			staffingPct: 43,
			stateUnemployed: 30486
		});
	});

	it('suggests research that helps the most building levels, unless it is already researched', () => {
		expect(adviseFor(belgium()).find((a) => a.id === 'research-suggestion')).toMatchObject({
			tech: 'Steam Donkey',
			current: 'Canneries',
			pm: 'Steam Donkey',
			buildings: ['logging_camp', 'iron_mine'],
			levels: 20
		});
		const busy = adviseFor(
			belgium((s) => (s.technology!.researching = { tech: 'steam_donkey', name: 'Steam Donkey' }))
		);
		expect(ids(busy)).not.toContain('research-suggestion');
	});

	it('warns when nothing is being researched', () => {
		const idle = adviseFor(belgium((s) => (s.technology!.researching = null)));
		expect(idle.find((a) => a.id === 'no-research')?.level).toBe('warn');
	});

	it('warns about separatism support, and says when it comes from a rival', () => {
		expect(adviseFor(belgium()).find((a) => a.id === 'separatism-support')).toMatchObject({
			level: 'warn',
			country: 'Netherlands',
			rival: true
		});
	});

	it('warns about a lobby that feels ignored, not about a content one', () => {
		expect(ids(adviseFor(belgium()))).not.toContain('unhappy-lobby');
		const unhappy = adviseFor(belgium((s) => (s.diplomacy.lobbies[0].appeasement = -3)));
		expect(unhappy.find((a) => a.id === 'unhappy-lobby')).toMatchObject({
			country: 'France',
			pro: true,
			groups: ['Armed Forces', 'Intelligentsia']
		});
	});

	it('says a deficit comes from construction when fixed costs are covered', () => {
		const d = adviseFor(belgium((s) => (s.economy.weeklyBalance = -2000))).find(
			(a) => a.id === 'deficit'
		);
		expect(d).toMatchObject({ construction: 11277, structuralBalance: 13785 });
	});

	it('names the largest fixed cost of a structural deficit, and skips the separate army advice', () => {
		const advice = adviseFor(
			belgium((s) => {
				s.economy.weeklyBalance = -3000;
				s.budget!.structuralBalance = -1500;
			})
		);
		expect(advice.find((a) => a.id === 'deficit')).toMatchObject({
			topGroup: { key: 'military', sharePct: 48, buildings: ['barrack', 'army_logistics_center'] },
			taxOption: 'grain'
		});
		expect(ids(advice)).not.toContain('military-heavy');
	});

	it('finds the expense group that rose since the previous save', () => {
		expect(adviseFor(belgium()).find((a) => a.id === 'expense-jump')).toMatchObject({
			level: 'warn',
			group: 'military',
			increase: 1741,
			since: '1848.8.1'
		});
		const steady = adviseFor(belgium((s) => (s.budget!.previous!.groups.military = 7600)));
		expect(ids(steady)).not.toContain('expense-jump');
	});

	it('notes an army that costs almost half of the fixed expenses', () => {
		expect(adviseFor(belgium()).find((a) => a.id === 'military-heavy')).toMatchObject({
			sharePct: 48,
			guarantors: ['Great Britain', 'Prussia'],
			buildings: [
				{ type: 'barrack', levels: 27 },
				{ type: 'naval_administration', levels: 15 }
			]
		});
	});

	it('flags expensive inputs only when they matter', () => {
		expect(ids(adviseFor(belgium()))).not.toContain('input-premium');
		const dear = adviseFor(belgium((s) => (s.budget!.pricePremium[0].perWeek = 600)));
		expect(dear.find((a) => a.id === 'input-premium')).toMatchObject({
			good: 'artillery',
			perWeek: 600
		});
	});

	it('explains where Radicals come from, leaving out "other"', () => {
		expect(adviseFor(belgium()).find((a) => a.id === 'radicals-cause')).toMatchObject({
			level: 'warn',
			causes: [
				{ cause: 'standard_of_living_reduction', sharePct: 32 },
				{ cause: 'low_standard_of_living', sharePct: 27 }
			],
			profession: { type: 'peasants', sharePct: 68 },
			unemployedSharePct: 23
		});
		expect(ids(adviseFor(belgium((s) => (s.unrest!.radicalsPct = 3))))).not.toContain(
			'radicals-cause'
		);
		// A falling Standard of Living is a main cause, and Meat is the dearest basic good
		expect(adviseFor(belgium()).find((x) => x.id === 'radicals-cause')).toMatchObject({
			dearGood: { good: 'meat', vsBasePct: 40, needs: ['Basic Food'] }
		});
	});

	it('warns about a hostile neighbour with its strength, and tells the army advice', () => {
		const advice = adviseFor(belgium());
		expect(advice.find((a) => a.id === 'hostile-neighbour')).toMatchObject({
			country: 'Netherlands',
			theirs: 740,
			yours: 684,
			protectors: ['France', 'Prussia']
		});
		expect(advice.find((a) => a.id === 'military-heavy')).toMatchObject({
			threat: 'Great Britain'
		});
	});

	it('groups treaties that stop being binding on the same day', () => {
		expect(adviseFor(belgium()).find((a) => a.id === 'treaty-ending')).toMatchObject({
			countries: ['Russia', 'Prussia'],
			ends: '1849.3.2',
			articles: ['guarantee_independence']
		});
	});

	it('handles an empty country without crashing', () => {
		const empty = belgium((s) => {
			s.states = [];
			s.buildings = [];
			s.prices = null;
			s.interestGroups = [];
			s.construction = {
				paused: false,
				sectorLevels: 0,
				governmentQueue: [],
				privateQueueCount: 0
			};
			s.economy.investmentPool = 0;
			s.economy.debtPct = 0;
			s.economy.taxLevel = 'medium';
			s.newProductionMethods = [];
			s.trade = null;
			s.laws = null;
			s.people = null;
			s.technology = null;
			s.budget = null;
			s.unrest = null;
			s.diplomacy = {
				attitudes: [],
				setbacks: [],
				treatiesEnding: [],
				friends: [],
				hostile: [],
				rivals: [],
				separatism: [],
				guarantors: [],
				lobbies: []
			};
		});
		expect(adviseFor(empty)).toEqual([]);
	});
});
