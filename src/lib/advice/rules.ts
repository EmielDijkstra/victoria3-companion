// Advice rules: Snapshot → ranked advice. Each rule returns a code plus the numbers that back it
// up; the texts (Dutch/English) live in texts.ts. Ported and extended from spike S5
// (spikes/advisor/rules.mjs, docs/spikes/s5-regels-vs-ai.md).
import type { BuildingInfo, PriceInfo, Snapshot, StateInfo, BudgetGroupKey } from '../snapshot';

export type AdviceLevel = 'urgent' | 'warn' | 'smart' | 'patience' | 'consider';

/** Order in the list: urgent first, "consider" last. */
const LEVEL_RANK: Record<AdviceLevel, number> = {
	urgent: 0,
	warn: 1,
	smart: 2,
	patience: 3,
	consider: 4
};

export type Advice =
	| {
			id: 'construction-paused';
			level: 'urgent';
			queued: number;
			costPerWeek: number;
			balance: number;
	  }
	| {
			id: 'deficit';
			/** patience: the deficit is construction and the Credit Limit is two years or more away */
			level: 'urgent' | 'patience';
			balance: number;
			debtPct: number;
			/** Construction goods per week; 0 when not building */
			construction?: number;
			/** Balance without construction */
			structuralBalance?: number;
			/** Largest fixed cost: group, share of fixed costs, main building types */
			topGroup?: { key: BudgetGroupKey; sharePct: number; buildings: string[] };
			weeksToCreditLimit?: number | null;
			/** Untaxed good with the most consumption tax potential */
			taxOption?: string;
	  }
	| {
			id: 'expense-jump';
			level: 'warn';
			group: BudgetGroupKey;
			increase: number;
			since: string;
			buildings: string[];
	  }
	| {
			id: 'military-heavy';
			level: 'consider';
			sharePct: number;
			perWeek: number;
			buildings: { type: string; levels: number }[];
			guarantors: string[];
			/** A hostile country about as strong as the player, or stronger */
			threat?: string;
	  }
	| {
			id: 'input-premium';
			level: 'consider';
			building: string;
			good: string;
			perWeek: number;
	  }
	| {
			id: 'debt-high';
			level: 'urgent' | 'warn';
			debt: number;
			credit: number;
			debtPct: number;
			balance: number;
	  }
	| {
			id: 'expand-best';
			level: 'smart';
			building: string;
			buildingState: string;
			profitPerLevel: number;
			good: string;
			price: number;
			base: number;
			vsBasePct: number;
			targetState: string;
			unemployed: number;
			queuedElsewhere: string[];
	  }
	| {
			id: 'unemployment';
			level: 'smart';
			unemployed: number;
			unemployedPct: number;
			targetState: string;
			stateUnemployed: number;
	  }
	| {
			id: 'more-construction';
			level: 'smart';
			investmentPool: number;
			sectorLevels: number;
			/** Where to build: the state with the most unemployed, so the new levels fill quickly */
			targetState?: string;
			stateUnemployed?: number;
			/** Building types the private builders spend the most on (largest first, max 3) */
			waitingFor?: string[];
	  }
	| {
			id: 'trade-capacity-full';
			level: 'smart';
			states: { state: string; capacity: number; used: number }[];
			/** Largest imports that cost more here than on the world market (max 2) */
			dearImports: string[];
	  }
	| {
			id: 'subsidized-export';
			level: 'consider';
			/** Goods with an import subsidy that the player exports */
			goods: { good: string; net: number; policy: string }[];
	  }
	| {
			id: 'import-what-you-make';
			level: 'smart';
			good: string;
			imported: number;
			produced: number;
			price: number;
			base: number;
			vsBasePct: number;
	  }
	| {
			id: 'law-with-support';
			level: 'consider';
			law: string;
			groupName: string;
			current: string;
			support: number;
			currentSupport: number;
			/** Interest groups for (approve or more) and against, most clout first, max 3 each */
			for: { name: string; cloutPct: number; strong: boolean }[];
			against: { name: string; cloutPct: number; strong: boolean }[];
			conditions: boolean;
	  }
	| {
			id: 'dear-basic-needs';
			level: 'smart';
			need: string;
			vsBasePct: number;
			/** The goods of that need that are most expensive, max 2 */
			goods: { good: string; vsBasePct: number }[];
	  }
	| {
			id: 'understaffed';
			level: 'consider';
			building: string;
			buildingState: string;
			staffingPct: number;
			stateUnemployed: number;
	  }
	| { id: 'no-research'; level: 'warn' }
	| {
			id: 'radicals-cause';
			level: 'warn';
			radicalsPct: number;
			yearChange: number | null;
			/** Main causes of new Radicals (max 2) */
			causes: { cause: string; sharePct: number }[];
			state?: { state: string; sharePct: number };
			profession?: { type: string; sharePct: number };
			unemployedSharePct: number;
			/** The dearest basic good, when a falling Standard of Living is a main cause */
			dearGood?: { good: string; vsBasePct: number; needs: string[] };
			/** A culture that is not primary with a large share of the Radicals */
			minority?: { culture: string; sharePct: number };
	  }
	| {
			id: 'hostile-neighbour';
			level: 'warn';
			country: string;
			attitude: string;
			theirs: number;
			yours: number;
			protectors: string[];
	  }
	| {
			id: 'treaty-ending';
			level: 'consider';
			countries: string[];
			ends: string;
			articles: string[];
	  }
	| { id: 'separatism-support'; level: 'warn'; country: string; rival: boolean }
	| {
			id: 'great-power-pressure';
			level: 'consider';
			country: string;
			theirs: number;
			yours: number;
			/** Other great powers that protect the player */
			protectors: string[];
	  }
	| {
			id: 'relations-setback';
			level: 'consider';
			country: string;
			type: string;
			date: string;
			/** The country protects the player or is one of the best relations */
			important: 'protector' | 'friend';
	  }
	| {
			id: 'unhappy-lobby';
			level: 'warn';
			country: string;
			pro: boolean;
			groups: string[];
	  }
	| {
			id: 'research-suggestion';
			level: 'consider';
			tech: string;
			/** Being researched now, when something else */
			current: string | null;
			pm: string;
			/** Building types that profit, most levels first (max 3) */
			buildings: string[];
			levels: number;
	  }
	| {
			id: 'new-production-methods';
			level: 'smart';
			/** Max 4, the ones with the most building levels first */
			methods: { name: string; buildings: { type: string; state: string; levels: number }[] }[];
	  }
	| {
			id: 'be-patient';
			level: 'patience';
			building: string;
			buildingState: string;
			staffingPct: number;
			profitPerWeek: number;
			good: string;
			vsBasePct: number;
	  }
	| {
			id: 'losing-building';
			level: 'warn';
			building: string;
			buildingState: string;
			staffingPct: number;
			loss: number;
			inputShortagePct: number;
	  }
	| {
			id: 'government-inputs';
			level: 'warn';
			building: string;
			buildingState: string;
			inputShortagePct: number;
			costPerWeek: number;
	  }
	| { id: 'angry-ig'; level: 'warn'; group: string; approval: number; cloutPct: number }
	| {
			id: 'lower-tax';
			level: 'consider';
			taxLevel: string;
			radicalsPct: number;
			standardOfLiving: number;
			balance: number;
			debtPct: number;
	  };

export type AdviceId = Advice['id'];

/** Main good a building produces (enough for the rules; not every building). */
export const OUTPUT_GOOD: Record<string, string> = {
	paper_mill: 'paper',
	explosives_factory: 'explosives',
	tooling_workshop: 'tools',
	steel_mill: 'steel',
	textile_mill: 'clothes',
	furniture_manufactory: 'furniture',
	glassworks: 'glass',
	logging_camp: 'wood',
	coal_mine: 'coal',
	iron_mine: 'iron',
	sulfur_mine: 'sulfur',
	lead_mine: 'lead',
	food_industry: 'groceries',
	chemical_plant: 'fertilizer',
	motor_industry: 'engines',
	arms_industry: 'small_arms',
	munition_plant: 'ammunition',
	shipyard: 'clippers',
	livestock_ranch: 'meat',
	wheat_farm: 'grain',
	rye_farm: 'grain',
	fishing_wharf: 'fish'
};

/** Buildings that are meant to cost money or are not "producers" in the usual sense. */
const NOT_A_PRODUCER =
	/^(government_administration|university|barrack|naval_|construction_sector|port|railway|army_logistics|naval_logistics|trade_center|urban_center|manor_house|financial_district|subsistence|company_|art_academy)/;

const GOVERNMENT = /^(government_administration|university)$/;

export const isProducer = (b: BuildingInfo) => !NOT_A_PRODUCER.test(b.type);

const round = (n: number) => Math.round(n);

/** low_subventions / high_subventions; not "no_tariffs_or_subventions" */
export const isSubsidy = (policy: string) => /^(low|high|very_high)_subventions$/.test(policy);

/** Days from game date a to b ("1838.12.4" → "1839.1.1" = 28). */
function daysBetween(a: string, b: string): number {
	const day = (d: string) => {
		const [y = 0, m = 1, dd = 1] = d.split('.').map(Number);
		return Date.UTC(y, m - 1, dd) / 86400000;
	};
	return day(b) - day(a);
}

function priceOf(prices: PriceInfo[] | null, good: string | undefined) {
	return good ? prices?.find((p) => p.good === good) : undefined;
}

/** Buildings tied to a resource in the state: they can only grow where one already stands. */
export const NEEDS_RESOURCE =
	/(_mine|_camp|_farm|_ranch|_plantation|fishing_wharf|whaling_station|oil_rig|rubber)/;

/** The state with the most people looking for work where this building type can be expanded. */
export function whereToExpand(s: Snapshot, b: BuildingInfo): StateInfo | undefined {
	const allowed = NEEDS_RESOURCE.test(b.type)
		? new Set(s.buildings.filter((x) => x.type === b.type).map((x) => x.state))
		: null;
	return mostUnemployed(s.states.filter((st) => !allowed || allowed.has(st.state)));
}

function mostUnemployed(states: StateInfo[]): StateInfo | undefined {
	return [...states].sort((a, b) => b.unemployed - a.unemployed)[0];
}

/** All advice for a snapshot, most important first. */
export function adviseFor(s: Snapshot): Advice[] {
	const out: Advice[] = [];
	const e = s.economy;
	const target = mostUnemployed(s.states);

	// Construction paused while projects wait
	if (s.construction.paused && s.construction.governmentQueue.length > 0) {
		out.push({
			id: 'construction-paused',
			level: 'urgent',
			queued: s.construction.governmentQueue.length,
			costPerWeek: e.constructionCostPerWeek,
			balance: e.weeklyBalance
		});
	}

	// Budget and debt
	const budget = s.budget;
	// Fixed costs: everything except construction
	const fixed = budget ? budget.groups.filter((g) => g.key !== 'construction') : [];
	const fixedTotal = fixed.reduce((n, g) => n + g.perWeek, 0);
	const shareOf = (perWeek: number) =>
		fixedTotal > 0 ? Math.round((perWeek / fixedTotal) * 100) : 0;
	const top = fixed[0];
	if (e.weeklyBalance < 0) {
		const investing =
			!!budget &&
			budget.construction > 0 &&
			budget.structuralBalance >= 0 &&
			(budget.weeksToCreditLimit ?? Infinity) >= 104 &&
			e.debtPct < 60;
		out.push({
			id: 'deficit',
			level: investing ? 'patience' : 'urgent',
			balance: e.weeklyBalance,
			debtPct: e.debtPct,
			...(budget
				? {
						construction: budget.construction,
						structuralBalance: budget.structuralBalance,
						weeksToCreditLimit: budget.weeksToCreditLimit,
						taxOption: budget.consumptionTaxOptions[0]?.good,
						...(top
							? {
									topGroup: {
										key: top.key,
										sharePct: shareOf(top.perWeek),
										buildings: top.buildings.slice(0, 2).map((b) => b.type)
									}
								}
							: {})
					}
				: {})
		});
	} else if (e.debtPct >= 40) {
		out.push({
			id: 'debt-high',
			level: e.debtPct >= 75 ? 'urgent' : 'warn',
			debt: e.debt,
			credit: e.creditLimit,
			debtPct: e.debtPct,
			balance: e.weeklyBalance
		});
	}

	// Expand the most profitable producer whose good is scarce, where people need jobs
	const best = s.buildings.find(
		(b) =>
			isProducer(b) &&
			b.staffingPct >= 80 &&
			b.profitPerLevel > 0 &&
			(priceOf(s.prices, OUTPUT_GOOD[b.type])?.vsBasePct ?? 0) > 10
	);
	// A mine, farm or camp needs the resource: only states that already have one qualify
	const expandIn = best && whereToExpand(s, best);
	if (best && expandIn) {
		const p = priceOf(s.prices, OUTPUT_GOOD[best.type])!;
		out.push({
			id: 'expand-best',
			level: 'smart',
			building: best.type,
			buildingState: best.state,
			profitPerLevel: best.profitPerLevel,
			good: p.good,
			price: p.price,
			base: p.base,
			vsBasePct: p.vsBasePct,
			targetState: expandIn.state,
			unemployed: expandIn.unemployed,
			queuedElsewhere: s.construction.governmentQueue
				.filter((q) => q.building === best.type && q.state !== expandIn.state)
				.map((q) => q.state)
		});
	} else if (target && s.population.unemployedPct >= 2) {
		// No clear winner to expand, but many people without work
		out.push({
			id: 'unemployment',
			level: 'smart',
			unemployed: s.population.unemployed,
			unemployedPct: s.population.unemployedPct,
			targetState: target.state,
			stateUnemployed: target.unemployed
		});
	}

	// Money waiting for construction capacity
	if (e.investmentPool > 100_000 && s.construction.sectorLevels < 10) {
		out.push({
			id: 'more-construction',
			level: 'smart',
			investmentPool: e.investmentPool,
			sectorLevels: s.construction.sectorLevels,
			...(target ? { targetState: target.state, stateUnemployed: target.unemployed } : {}),
			...(e.investmentByBuilding?.length
				? { waitingFor: e.investmentByBuilding.slice(0, 3).map((i) => i.building) }
				: {})
		});
	}

	// Trade (spike S6): capacity, subsidies, imports
	const trade = s.trade;
	if (trade) {
		const full = trade.states.filter((t) => t.capacity > 0 && t.used / t.capacity >= 0.95);
		if (full.length > 0) {
			out.push({
				id: 'trade-capacity-full',
				level: 'smart',
				states: full,
				dearImports: trade.goods
					.filter((t) => t.net < 0 && t.worldPrice > 0 && t.localPrice > t.worldPrice * 1.1)
					.slice(0, 2)
					.map((t) => t.good)
			});
		}
		const subsidized = trade.goods.filter((t) => t.net > 0 && isSubsidy(t.importPolicy));
		if (subsidized.length > 0) {
			out.push({
				id: 'subsidized-export',
				level: 'consider',
				goods: subsidized.map((t) => ({ good: t.good, net: t.net, policy: t.importPolicy }))
			});
		}
		const made = trade.goods.find(
			(t) => t.net <= -5 && t.produced > 0 && t.base > 0 && t.localPrice >= t.base * 1.15
		);
		if (made) {
			out.push({
				id: 'import-what-you-make',
				level: 'smart',
				good: made.good,
				imported: -made.net,
				produced: made.produced,
				price: made.localPrice,
				base: made.base,
				vsBasePct: round((made.localPrice / made.base - 1) * 100)
			});
		}
	}

	// A law with clearly more support than the current one in its group (spike S6). Support is
	// the clout-weighted stance of the interest groups; it says what is feasible, not what is good.
	const lawPick = (s.laws ?? [])
		.flatMap((g) => g.options.map((o) => ({ g, o, gain: o.support - g.activeSupport })))
		.filter(({ o, gain }) => o.support >= 0.3 && gain >= 0.3)
		.sort((a, b) => b.gain - a.gain)[0];
	if (lawPick) {
		const side = (approve: boolean) =>
			lawPick.o.stances
				.filter((st) =>
					approve
						? /approve$/.test(st.stance) && !/disapprove/.test(st.stance)
						: /disapprove/.test(st.stance)
				)
				.slice(0, 3)
				.map((st) => ({
					name: st.name,
					cloutPct: st.cloutPct,
					strong: st.stance.startsWith('strongly')
				}));
		out.push({
			id: 'law-with-support',
			level: 'consider',
			law: lawPick.o.name,
			groupName: lawPick.g.name,
			current: lawPick.g.activeName,
			support: lawPick.o.support,
			currentSupport: lawPick.g.activeSupport,
			for: side(true),
			against: side(false),
			conditions: lawPick.o.conditions
		});
	}

	// Population (spike S6): expensive basic needs lower the Standard of Living of workers and
	// peasants; half-empty buildings next to unemployed people point at missing qualifications
	const people = s.people;
	if (people) {
		const need = people.needs[0];
		if (need && need.vsBasePct >= 25) {
			out.push({
				id: 'dear-basic-needs',
				level: 'smart',
				need: need.name,
				vsBasePct: need.vsBasePct,
				goods: need.goods.filter((gd) => gd.vsBasePct >= 15).slice(0, 2)
			});
		}
		const empty = people.understaffed[0];
		if (empty) {
			out.push({
				id: 'understaffed',
				level: 'consider',
				building: empty.type,
				buildingState: empty.state,
				staffingPct: empty.staffingPct,
				stateUnemployed: empty.stateUnemployed
			});
		}
	}

	// Budget (#53): what changed since the previous save, the army as largest fixed cost, and
	// expensive inputs for buildings the state pays for
	if (budget) {
		const prev = budget.previous;
		const recent = prev && daysBetween(prev.date, s.date) <= 92;
		if (prev && recent) {
			const jump = budget.groups
				.filter((g) => g.key !== 'construction' && g.key !== 'other')
				.map((g) => ({ g, increase: g.perWeek - (prev.groups[g.key] ?? 0) }))
				.filter(({ g, increase }) => increase >= 500 && increase >= 0.2 * (g.perWeek - increase))
				.sort((a, b) => b.increase - a.increase)[0];
			if (jump) {
				out.push({
					id: 'expense-jump',
					level: 'warn',
					group: jump.g.key,
					increase: round(jump.increase),
					since: prev.date,
					buildings: jump.g.buildings.slice(0, 2).map((b) => b.type)
				});
			}
		}
		const military = fixed.find((g) => g.key === 'military');
		const threatening = (s.diplomacy?.attitudes ?? []).find(
			(a) =>
				/belligerent|antagonistic|domineering/.test(a.attitude) &&
				a.strength &&
				a.strength.theirs >= a.strength.yours * 0.8
		);
		const deficitNamesArmy = e.weeklyBalance < 0 && top?.key === 'military';
		if (military && shareOf(military.perWeek) >= 40 && !deficitNamesArmy) {
			out.push({
				id: 'military-heavy',
				level: 'consider',
				sharePct: shareOf(military.perWeek),
				perWeek: military.perWeek,
				buildings: military.buildings
					.filter((b) => /barrack|naval_administration/.test(b.type))
					.map((b) => ({ type: b.type, levels: b.levels })),
				guarantors: (s.diplomacy?.guarantors ?? []).map((c) => c.name),
				...(threatening ? { threat: threatening.name } : {})
			});
		}
		const dear = budget.pricePremium[0];
		if (dear && dear.perWeek >= 250) {
			out.push({ id: 'input-premium', level: 'consider', ...dear });
		}
	}

	// Diplomacy (spike S6): a country stirring up separatism, and lobbies that feel ignored
	const diplo = s.diplomacy;
	if (diplo) {
		const stirrer = diplo.separatism[0];
		if (stirrer) {
			out.push({
				id: 'separatism-support',
				level: 'warn',
				country: stirrer.name,
				rival: diplo.rivals.some((r) => r.tag === stirrer.tag)
			});
		}
		const lobby = diplo.lobbies.find((l) => l.appeasement < 0);
		if (lobby) {
			out.push({
				id: 'unhappy-lobby',
				level: 'warn',
				country: lobby.target.name,
				pro: lobby.pro,
				groups: lobby.groups
			});
		}
	}

	// Radicals (#56): where they are and why, from the save's own breakdown
	const unrest = s.unrest;
	if (unrest && unrest.radicalsPct >= 5 && unrest.causes.length > 0) {
		const minority = unrest.cultures.find((c) => !c.primary && c.sharePct >= 15);
		const solCause = unrest.causes.some(
			(c) => /standard_of_living/.test(c.cause) && c.sharePct >= 20
		);
		const needs = s.people?.needs ?? [];
		const dear = needs.flatMap((n) => n.goods).sort((a, b) => b.vsBasePct - a.vsBasePct)[0];
		out.push({
			id: 'radicals-cause',
			level: 'warn',
			radicalsPct: unrest.radicalsPct,
			yearChange: unrest.yearChange,
			causes: unrest.causes.filter((c) => c.cause !== 'other').slice(0, 2),
			state: unrest.states[0],
			profession: unrest.professions[0],
			unemployedSharePct: unrest.unemployedSharePct,
			...(minority ? { minority: { culture: minority.culture, sharePct: minority.sharePct } } : {}),
			...(solCause && dear && dear.vsBasePct >= 25
				? {
						dearGood: {
							good: dear.good,
							vsBasePct: dear.vsBasePct,
							needs: [
								...new Set(
									needs.filter((n) => n.goods.some((g) => g.good === dear.good)).map((n) => n.name)
								)
							]
						}
					}
				: {})
		});
	}

	// Diplomacy (#56): a hostile country about as strong as you, and treaties that stop binding
	const dip = s.diplomacy;
	if (dip) {
		const hostile = dip.attitudes.find(
			(a) =>
				/belligerent|antagonistic/.test(a.attitude) &&
				a.strength &&
				a.strength.theirs >= a.strength.yours * 0.5
		);
		if (hostile && hostile.strength) {
			out.push({
				id: 'hostile-neighbour',
				level: 'warn',
				country: hostile.name,
				attitude: hostile.attitude,
				theirs: hostile.strength.theirs,
				yours: hostile.strength.yours,
				protectors: dip.attitudes
					.filter((a) => a.attitude === 'protective')
					.slice(0, 3)
					.map((a) => a.name)
			});
		}
		// A great power that wants you in its sphere, much stronger than you
		const pressure = dip.attitudes.find(
			(a) => a.attitude === 'domineering' && a.strength && a.strength.theirs >= a.strength.yours * 2
		);
		if (pressure && pressure.strength) {
			out.push({
				id: 'great-power-pressure',
				level: 'consider',
				country: pressure.name,
				theirs: pressure.strength.theirs,
				yours: pressure.strength.yours,
				protectors: dip.attitudes
					.filter((a) => a.attitude === 'protective' && a.tag !== pressure.tag)
					.slice(0, 3)
					.map((a) => a.name)
			});
		}
		// Something hurt relations with a country that matters to you
		const protectorTags = new Set(
			dip.attitudes.filter((a) => a.attitude === 'protective').map((a) => a.tag)
		);
		const friendTags = new Set(dip.friends.map((f) => f.tag));
		const setback = dip.setbacks.find(
			(x) => protectorTags.has(x.country.tag) || friendTags.has(x.country.tag)
		);
		if (setback) {
			out.push({
				id: 'relations-setback',
				level: 'consider',
				country: setback.country.name,
				type: setback.type,
				date: setback.date,
				important: protectorTags.has(setback.country.tag) ? 'protector' : 'friend'
			});
		}

		const ending = dip.treatiesEnding[0];
		if (ending) {
			const sameDay = dip.treatiesEnding.filter((t) => t.ends === ending.ends);
			out.push({
				id: 'treaty-ending',
				level: 'consider',
				countries: sameDay.map((t) => t.country.name),
				ends: ending.ends,
				articles: [...new Set(sameDay.flatMap((t) => t.articles))]
			});
		}
	}

	// Research (spike S6): always research something, and prefer what helps your own buildings
	const tech = s.technology;
	if (tech) {
		if (!tech.researching) out.push({ id: 'no-research', level: 'warn' });
		const pick = tech.suggestions[0];
		if (pick && pick.tech !== tech.researching?.tech && pick.levels >= 5) {
			const main = pick.unlocks[0];
			out.push({
				id: 'research-suggestion',
				level: 'consider',
				tech: pick.name,
				current: tech.researching?.name ?? null,
				pm: main.pm,
				buildings: [
					...new Set(pick.unlocks.filter((u) => u.pm === main.pm).map((u) => u.building))
				].slice(0, 3),
				levels: pick.unlocks.filter((u) => u.pm === main.pm).reduce((n, u) => n + u.levels, 0)
			});
		}
	}

	// The game unlocked production methods that the player's buildings do not use yet
	const levelsOf = (m: { buildings: { levels: number }[] }) =>
		m.buildings.reduce((n, b) => n + b.levels, 0);
	const methods = [...(s.newProductionMethods ?? [])]
		.sort((a, b) => levelsOf(b) - levelsOf(a))
		.slice(0, 4)
		.map((m) => ({ name: m.name, buildings: m.buildings }));
	if (methods.length > 0) out.push({ id: 'new-production-methods', level: 'smart', methods });

	for (const b of s.buildings) {
		// New producer of a scarce good, still hiring: be patient
		const p = priceOf(s.prices, OUTPUT_GOOD[b.type]);
		if (isProducer(b) && b.staffingPct < 25 && p && p.vsBasePct > 30) {
			out.push({
				id: 'be-patient',
				level: 'patience',
				building: b.type,
				buildingState: b.state,
				staffingPct: b.staffingPct,
				profitPerWeek: b.profitPerWeek,
				good: p.good,
				vsBasePct: p.vsBasePct
			});
		}
		// Staffed producer that still loses money
		if (isProducer(b) && b.staffingPct >= 50 && b.profitPerWeek < 0) {
			out.push({
				id: 'losing-building',
				level: 'warn',
				building: b.type,
				buildingState: b.state,
				staffingPct: b.staffingPct,
				loss: -b.profitPerWeek,
				inputShortagePct: b.inputShortagePct
			});
		}
		// Government buildings short of inputs (e.g. paper): they work worse and cost more
		if (GOVERNMENT.test(b.type) && b.inputShortagePct >= 10) {
			out.push({
				id: 'government-inputs',
				level: 'warn',
				building: b.type,
				buildingState: b.state,
				inputShortagePct: b.inputShortagePct,
				costPerWeek: -b.profitPerWeek
			});
		}
	}

	// Unhappy and powerful interest groups
	for (const ig of s.interestGroups) {
		if (ig.approval <= -5 && ig.cloutPct >= 10) {
			out.push({
				id: 'angry-ig',
				level: 'warn',
				group: ig.group,
				approval: ig.approval,
				cloutPct: ig.cloutPct
			});
		}
	}

	// High taxes, many radicals, and the budget allows a step down
	if (
		/^(very_high|high)$/.test(e.taxLevel) &&
		s.population.radicalsPct > 15 &&
		e.weeklyBalance > 0
	) {
		out.push({
			id: 'lower-tax',
			level: 'consider',
			taxLevel: e.taxLevel,
			radicalsPct: s.population.radicalsPct,
			standardOfLiving: s.population.standardOfLiving,
			balance: e.weeklyBalance,
			debtPct: e.debtPct
		});
	}

	// Stable sort: by level, keeping the rule order above within a level
	return out
		.map((a, i) => ({ a, i }))
		.sort((x, y) => LEVEL_RANK[x.a.level] - LEVEL_RANK[y.a.level] || x.i - y.i)
		.map(({ a }) => a);
}
