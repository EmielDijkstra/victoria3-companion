// Build a Snapshot from a save converted to JSON (Rakaly). Works on the parsed gamestate only,
// so any source that produces the same structure (binary via Rakaly, a text save) can use it.
// Field paths: docs/save-structuur.md. Ported from spikes/advisor/facts.mjs.
import {
	isTestedVersion,
	type BuildingInfo,
	type LawGroupInfo,
	type LawStance,
	type NewProductionMethod,
	type BudgetGroup,
	type BudgetGroupKey,
	type BudgetInfo,
	type DiplomacyInfo,
	type PeopleInfo,
	type UnrestInfo,
	type TechInfo,
	type TradeInfo,
	type PriceInfo,
	type Snapshot
} from '../src/lib/snapshot';
import type {
	GameNames,
	GoodDefinition,
	LawData,
	PopulationData,
	ProductionMethodData,
	Stance,
	TechData
} from './game-data';

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const titleCase = (key: string) =>
	key
		.split('_')
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join(' ');
const round = (x: number, digits = 0) => Math.round(x * 10 ** digits) / 10 ** digits;
const sum = (values: unknown[]) => values.reduce<number>((a, b) => a + num(b), 0);
const strip = (s: string, prefix: string) => (s.startsWith(prefix) ? s.slice(prefix.length) : s);

/**
 * Newest value of a time series. Series are ring buffers: when full, the game writes from the
 * front again, so the newest value is not always the last one (spike S2).
 */
export function newestOfChannel(series: unknown): number {
	const channel = obj(obj(obj(series).channels)['0']);
	const values = arr(channel.values);
	if (values.length === 0) return 0;
	const index = num(channel.index);
	return num(values[(((index - 1) % values.length) + values.length) % values.length]);
}

export function newestOfWeekly(trend: unknown): number {
	const weekly = obj(obj(trend).weekly);
	const samples = arr(weekly.samples);
	if (samples.length === 0) return 0;
	const index = num(weekly.sample_index);
	return num(samples[(((index - 1) % samples.length) + samples.length) % samples.length]);
}

/**
 * The game lists newly unlocked production methods (`new_production_methods_v2`, none in use yet,
 * spike S6). A building can switch when one of its current methods is in the same group.
 */
export function newProductionMethods(
	unlocked: string[],
	buildings: Record<string, unknown>[],
	pmData: ProductionMethodData | null,
	stateKey: (id: number) => string
): NewProductionMethod[] {
	if (!pmData) return [];
	return unlocked
		.map((pm) => {
			const groups = new Set(pmData.groups[pm] ?? []);
			const candidates = buildings.filter((b) => {
				const current = arr(b.production_methods).map(str);
				if (current.includes(pm)) return false;
				// The building type must have one of the method's groups. Groups can share methods
				// (every mine has "no explosives"), so a shared current method is not enough.
				const own = pmData.buildingGroups[str(b.building)];
				if (own) return own.some((group) => groups.has(group));
				return current.some((p) => (pmData.groups[p] ?? []).some((group) => groups.has(group)));
			});
			return {
				pm,
				name: pmData.names[pm] ?? titleCase(strip(pm, 'pm_')),
				buildings: candidates
					.map((b) => ({
						type: strip(str(b.building), 'building_'),
						state: stateKey(num(b.state)),
						levels: num(b.levels)
					}))
					.sort((a, b) => b.levels - a.levels)
			};
		})
		.filter((p) => p.buildings.length > 0)
		.reduce<NewProductionMethod[]>((merged, p) => {
			const same = merged.find((m) => m.name === p.name);
			if (same)
				same.buildings = [...same.buildings, ...p.buildings].sort((a, b) => b.levels - a.levels);
			else merged.push(p);
			return merged;
		}, []);
}

/** Trade of the player's country: capacity, traded goods with prices and policies, partners. */
export function buildTrade(
	g: Json,
	c: Json,
	playerId: number,
	myStates: number[],
	goods: GoodDefinition[],
	stateKey: (id: number) => string
): TradeInfo {
	const stateDb = obj(obj(g.states).database);
	const myBuildings = Object.values(obj(obj(g.building_manager).database))
		.map(obj)
		.filter((b) => myStates.includes(num(b.state)));

	const net: Record<string, number> = {};
	const produced: Record<string, number> = {};
	for (const id of myStates)
		for (const [good, v] of Object.entries(obj(obj(obj(stateDb[String(id)]).trade).goods)))
			net[good] = (net[good] ?? 0) + num(obj(v).value);
	for (const b of myBuildings)
		for (const [good, v] of Object.entries(obj(obj(b.output_goods).goods)))
			produced[good] = (produced[good] ?? 0) + num(obj(v).value);

	const prices = obj(obj(obj(c.budget).current_price_report).goods);
	const world = obj(obj(obj(obj(g.market_manager).world_market).price_trend).channels);
	const policy = (field: unknown, id: string) => str(obj(obj(field)[id]).level);
	const countries = obj(obj(g.country_manager).database);

	const centers = myBuildings.filter((b) => str(b.building) === 'building_trade_center');
	const total = (field: string) => round(centers.reduce((n, b) => n + num(b[field]), 0));

	return {
		states: myStates
			.map((id) => ({ id, s: obj(stateDb[String(id)]) }))
			.filter(({ s }) => num(s.trade_capacity) > 0)
			.map(({ id, s }) => ({
				state: stateKey(id),
				capacity: round(num(s.trade_capacity)),
				used: round(num(s.trade_capacity_usage))
			})),
		goods: Object.entries(net)
			.filter(([id, n]) => n !== 0 && goods[Number(id)])
			.map(([id, n]) => {
				const ch = obj(world[id]);
				return {
					good: goods[Number(id)].name,
					net: round(n),
					localPrice: round(num(obj(prices[id]).value), 1),
					worldPrice: round(
						arr(ch.values).length ? newestOfChannel({ channels: { 0: ch } }) : 0,
						1
					),
					base: goods[Number(id)].cost ?? 0,
					importPolicy: policy(c.import_tariffs, id),
					exportPolicy: policy(c.export_tariffs, id),
					produced: round(produced[id] ?? 0)
				};
			})
			.sort((a, b) => a.net - b.net),
		partners: [
			...new Set(
				Object.values(obj(obj(g.treaty_article_manager).database))
					.map(obj)
					.filter((a) => str(a.article) === 'trade_privilege' && num(a.source_country) === playerId)
					.map((a) => str(obj(countries[String(num(a.target_country))]).definition))
					.filter(Boolean)
			)
		].sort(),
		tradeCenters: {
			levels: centers.reduce((n, b) => n + num(b.levels), 0),
			revenue: total('trade_revenue'),
			tariffs: total('tariffs'),
			subventions: total('subventions'),
			profit: total('profit_after_reserves')
		}
	};
}

const STANCE_VALUE: Record<Stance, number> = {
	strongly_approve: 2,
	approve: 1,
	neutral: 0,
	disapprove: -1,
	strongly_disapprove: -2
};
const STANCE_OF: Stance[] = [
	'strongly_disapprove',
	'disapprove',
	'neutral',
	'approve',
	'strongly_approve'
];

/**
 * Law groups of the player: the current law and the alternatives that are unlocked (technology
 * known, not restricted to other countries), with the clout-weighted stance of the interest
 * groups. An interest group's stance is the sum over its ideologies, as in the game.
 */
export function buildLaws(g: Json, playerId: number, data: LawData): LawGroupInfo[] {
	const techs = new Set(
		Object.values(obj(obj(g.technology).database))
			.map(obj)
			.filter((t) => num(t.country) === playerId)
			.flatMap((t) => arr(t.acquired_technologies).map(str))
	);
	const igs = Object.values(obj(obj(g.interest_groups).database))
		.map(obj)
		.filter((ig) => num(ig.country) === playerId)
		.map((ig) => ({
			key: str(ig.definition),
			clout: num(ig.clout),
			ideologies: arr(ig.ideologies).map(str)
		}));
	const name = (key: string, prefix: string) => data.names[key] ?? titleCase(strip(key, prefix));

	// −2 … +2: the sum of what the group's ideologies think of the law
	const value = (ig: (typeof igs)[number], law: string) =>
		Math.max(
			-2,
			Math.min(
				2,
				ig.ideologies.reduce(
					(n, id) => n + STANCE_VALUE[data.ideologies[id]?.[law] ?? 'neutral'],
					0
				)
			)
		);
	const support = (law: string) =>
		round(
			igs.reduce((n, ig) => n + ig.clout * value(ig, law), 0),
			2
		);
	const visible = (law: string): LawStance[] =>
		igs
			.map((ig) => ({
				ig: strip(ig.key, 'ig_'),
				name: name(ig.key, 'ig_'),
				stance: STANCE_OF[value(ig, law) + 2],
				cloutPct: round(ig.clout * 100, 1)
			}))
			.filter((st) => st.stance !== 'neutral')
			.sort((a, b) => b.cloutPct - a.cloutPct);

	const active = Object.values(obj(obj(g.laws).database))
		.map(obj)
		.filter((l) => num(l.country) === playerId && l.active === true)
		.map((l) => str(l.law))
		.filter((law) => data.laws[law]);

	return active
		.map((law) => {
			const group = data.laws[law].group;
			const options = Object.entries(data.laws)
				.filter(
					([other, def]) =>
						other !== law &&
						def.group === group &&
						!def.restricted &&
						def.techs.every((t) => techs.has(t))
				)
				.map(([other, def]) => ({
					law: strip(other, 'law_'),
					name: name(other, 'law_'),
					support: support(other),
					stances: visible(other),
					conditions: def.conditions
				}))
				.sort((a, b) => b.support - a.support);
			return {
				group: strip(group, 'lawgroup_'),
				name: name(group, 'lawgroup_'),
				active: strip(law, 'law_'),
				activeName: name(law, 'law_'),
				activeSupport: support(law),
				options
			};
		})
		.filter((gr) => gr.options.length > 0);
}

/** Needs that weigh most on workers and peasants (the lower strata). */
const BASIC_NEEDS = [
	'popneed_basic_food',
	'popneed_simple_clothing',
	'popneed_heating',
	'popneed_crude_items'
];

/** "[15, {"0": 510}, {"1": 2400}, …]": the first number is the length, then one object per index. */
export function indexedArray(v: unknown): Record<number, number> {
	const out: Record<number, number> = {};
	for (const item of arr(v).slice(1))
		for (const [k, n] of Object.entries(obj(item))) out[Number(k)] = num(n);
	return out;
}

/**
 * Population of the player: workforce per profession, how expensive the basic needs are, food
 * security per state and buildings that stay half empty although people look for work.
 */
export function buildPeople(
	g: Json,
	c: Json,
	myStates: number[],
	goods: GoodDefinition[],
	data: PopulationData,
	buildings: { type: string; state: string; levels: number; staffingPct: number }[],
	unemployedByState: Record<string, number>,
	stateKey: (id: number) => string
): PeopleInfo {
	const workforce = indexedArray(obj(c.pop_statistics).population_workforce_by_profession);
	const prices = obj(obj(obj(c.budget).current_price_report).goods);
	const goodIndex = new Map(goods.map((gd, i) => [gd.name, i]));
	const ratio = (good: string) => {
		const i = goodIndex.get(good);
		const base = i === undefined ? 0 : (goods[i].cost ?? 0);
		const price = i === undefined ? 0 : num(obj(prices[String(i)]).value);
		return base > 0 && price > 0 ? price / base : null;
	};

	const needs = data.needs
		.filter((n) => BASIC_NEEDS.includes(n.need))
		.map((n) => {
			const priced = n.goods
				.map((gd) => ({ ...gd, r: ratio(gd.good) }))
				.filter((gd): gd is typeof gd & { r: number } => gd.r !== null);
			const weight = priced.reduce((t, gd) => t + gd.weight, 0);
			const avg = weight > 0 ? priced.reduce((t, gd) => t + gd.weight * gd.r, 0) / weight : 1;
			return {
				need: n.need,
				name: data.needNames[n.need] ?? titleCase(strip(n.need, 'popneed_')),
				vsBasePct: round((avg - 1) * 100),
				goods: priced
					.map((gd) => ({ good: gd.good, vsBasePct: round((gd.r - 1) * 100) }))
					.sort((a, b) => b.vsBasePct - a.vsBasePct)
			};
		})
		.sort((a, b) => b.vsBasePct - a.vsBasePct);

	// Food security per state, weighted by workforce (pops is the largest part of the save)
	const food: Record<string, { sum: number; weight: number }> = {};
	for (const p of Object.values(obj(obj(g.pops).database))) {
		const pop = obj(p);
		const location = num(pop.location);
		if (!myStates.includes(location)) continue;
		const fs = obj(pop.food_security);
		if (fs.value === undefined) continue;
		const w = num(pop.workforce) + num(pop.dependents);
		const key = stateKey(location);
		food[key] ??= { sum: 0, weight: 0 };
		food[key].sum += num(fs.value) * w;
		food[key].weight += w;
	}

	return {
		professions: Object.entries(workforce)
			.map(([i, n]) => ({ type: data.popTypes[Number(i)] ?? `pop_${i}`, workforce: round(n) }))
			.filter((p) => p.workforce > 0)
			.sort((a, b) => b.workforce - a.workforce),
		needs,
		foodSecurity: Object.entries(food)
			.filter(([, f]) => f.weight > 0)
			.map(([state, f]) => ({ state, value: round(f.sum / f.weight, 2) })),
		understaffed: buildings
			.filter(
				(b) =>
					b.levels >= 2 &&
					b.staffingPct >= 25 &&
					b.staffingPct < 60 &&
					(unemployedByState[b.state] ?? 0) >= 5000
			)
			.map((b) => ({
				type: b.type,
				state: b.state,
				levels: b.levels,
				staffingPct: b.staffingPct,
				stateUnemployed: unemployedByState[b.state]
			}))
			.sort((a, b) => a.staffingPct - b.staffingPct)
	};
}

/**
 * Research of the player: what is being researched, what spreads from other countries, and which
 * technologies that can be researched now unlock production methods for the player's own building
 * types (scored by the building levels that profit).
 */
export function buildTech(
	g: Json,
	playerId: number,
	myStates: number[],
	data: TechData,
	pmData: ProductionMethodData | null
): TechInfo {
	const record = obj(
		Object.values(obj(obj(g.technology).database))
			.map(obj)
			.find((t) => num(t.country) === playerId)
	);
	const acquired = new Set(arr(record.acquired_technologies).map(str));
	const name = (key: string) => data.names[key] ?? titleCase(key);
	const researching = str(record.research_technology);

	// Building levels per type (with prefix, as in the game files)
	const levels: Record<string, number> = {};
	for (const b of Object.values(obj(obj(g.building_manager).database)).map(obj))
		if (myStates.includes(num(b.state)) && num(b.levels) > 0)
			levels[str(b.building)] = (levels[str(b.building)] ?? 0) + num(b.levels);

	const suggestions = Object.entries(data.techs)
		.filter(([tech, def]) => !acquired.has(tech) && def.requires.every((r) => acquired.has(r)))
		.map(([tech]) => {
			const unlocks = pmData
				? Object.entries(data.pmTechs)
						.filter(([, techs]) => techs.includes(tech))
						.flatMap(([pm]) => {
							const groups = new Set(pmData.groups[pm] ?? []);
							return Object.entries(levels)
								.filter(([type]) =>
									(pmData.buildingGroups[type] ?? []).some((gr) => groups.has(gr))
								)
								.map(([type, n]) => ({
									pm: pmData.names[pm] ?? titleCase(strip(pm, 'pm_')),
									building: strip(type, 'building_'),
									levels: n
								}));
						})
						.sort((a, b) => b.levels - a.levels)
				: [];
			return {
				tech,
				name: name(tech),
				unlocks,
				levels: unlocks.reduce((n, u) => n + u.levels, 0)
			};
		})
		.filter((t) => t.levels > 0)
		.sort((a, b) => b.levels - a.levels)
		.slice(0, 3);

	return {
		researching: researching ? { tech: researching, name: name(researching) } : null,
		spreading: arr(record.currently_spreading_technologies).map(str).map(name),
		suggestions
	};
}

/** "1843.1.25.6" → days since year 0 (good enough to compare and add periods). */
export function gameDays(date: string): number {
	const [y = 0, m = 1, d = 1] = date.split('.').map(Number);
	return Date.UTC(y, m - 1, d) / 86400000;
}
const dateOfDays = (days: number) => {
	const t = new Date(days * 86400000);
	return `${t.getUTCFullYear()}.${t.getUTCMonth() + 1}.${t.getUTCDate()}`;
};

const HOSTILE = new Set(['belligerent', 'antagonistic', 'domineering', 'wary', 'defiant']);
const FRIENDLY = new Set(['protective']);
const SETBACKS = new Set([
	'catalyst_relations_level_decreased',
	'catalyst_joined_different_bloc',
	'catalyst_ideological_drift',
	'catalyst_increased_relations_with_rival',
	'catalyst_diplomatic_incident'
]);

/**
 * Where the Radicals are (states, professions, cultures, unemployed) and why, from the save's
 * own breakdown of the past 52 weeks (#56). Shares are relative: the save counts Radicals per pop
 * differently from the country total, so absolute numbers come from the country statistics.
 */
export function buildUnrest(
	g: Json,
	c: Json,
	myStates: number[],
	causeKeys: string[] | null,
	stateKey: (id: number) => string
): UnrestInfo | null {
	const ps = obj(c.pop_statistics);
	const rl = obj(c.pop_radicals_and_loyalists_statistics);
	const weeks = arr(rl.radicals_increase_data_2);
	if (weeks.length === 0) return null;

	const totals: number[] = [];
	for (const w of weeks)
		arr(obj(w).population_data).forEach((v, i) => (totals[i] = (totals[i] ?? 0) + num(v)));
	const causeSum = totals.reduce((a, b) => a + (b ?? 0), 0);

	const byState: Record<string, number> = {};
	const byType: Record<string, number> = {};
	const byCulture: Record<string, number> = {};
	let unemployed = 0;
	let all = 0;
	const cultures = obj(obj(g.cultures).database);
	const primary = new Set(arr(c.cultures).map(num));
	for (const p of Object.values(obj(obj(g.pops).database)).map(obj)) {
		const location = num(p.location);
		if (!myStates.includes(location)) continue;
		const share = Math.max(0, -num(p.loyalists_and_radicals)) * num(p.workforce);
		if (share <= 0) continue;
		all += share;
		byState[stateKey(location)] = (byState[stateKey(location)] ?? 0) + share;
		byType[str(p.type)] = (byType[str(p.type)] ?? 0) + share;
		const culture = String(num(p.culture));
		byCulture[culture] = (byCulture[culture] ?? 0) + share;
		if (p.workplace === undefined || num(p.workplace) === 4294967295) unemployed += share;
	}
	const pct = (v: number, total: number) => (total > 0 ? round((v / total) * 100) : 0);
	const ranked = <T>(o: Record<string, number>, make: (k: string, sharePct: number) => T) =>
		Object.entries(o)
			.sort((a, b) => b[1] - a[1])
			.map(([k, v]) => make(k, pct(v, all)))
			.filter((x) => (x as { sharePct: number }).sharePct >= 1);

	// Radicals about a year ago, from the country's trend series
	const trend = obj(ps.trend_radicals);
	const ch = obj(obj(trend.channels)['0']);
	const values = arr(ch.values).map(num);
	const rate = num(trend.sample_rate) || 1;
	const back = Math.round(365 / rate);
	let yearChange: number | null = null;
	if (values.length > back) {
		const start = num(ch.index) % values.length;
		const ordered = [...values.slice(start), ...values.slice(0, start)];
		yearChange = round(num(ps.population_radicals) - ordered[ordered.length - 1 - back]);
	}

	const population =
		num(ps.population_lower_strata) +
		num(ps.population_middle_strata) +
		num(ps.population_upper_strata);
	return {
		radicals: round(num(ps.population_radicals)),
		radicalsPct: population > 0 ? round((num(ps.population_radicals) / population) * 100, 1) : 0,
		yearChange,
		causes: totals
			.map((v, i) => ({ cause: causeKeys?.[i] ?? `cause_${i}`, sharePct: pct(v ?? 0, causeSum) }))
			.filter((x) => x.sharePct >= 1)
			.sort((a, b) => b.sharePct - a.sharePct),
		states: ranked(byState, (state, sharePct) => ({ state, sharePct })),
		professions: ranked(byType, (type, sharePct) => ({ type, sharePct })),
		cultures: ranked(byCulture, (id, sharePct) => ({
			culture: str(obj(cultures[id]).type) || id,
			sharePct,
			primary: primary.has(Number(id))
		})),
		unemployedSharePct: pct(unemployed, all)
	};
}

/** Relations, rivals, separatism, guarantees and lobbies of the player (spike S6). */
export function buildDiplomacy(g: Json, playerId: number, names: GameNames | null): DiplomacyInfo {
	const countries = obj(obj(g.country_manager).database);
	const ref = (id: number) => {
		const tag = str(obj(countries[String(id)]).definition) || String(id);
		return { tag, name: names?.countries?.[tag] ?? tag };
	};
	const relations = Object.values(obj(obj(g.relations).database))
		.map(obj)
		.filter(
			(r) => num(obj(r.first).country) === playerId || num(obj(r.second).country) === playerId
		)
		.map((r) => {
			const first = num(obj(r.first).country);
			const other = first === playerId ? num(obj(r.second).country) : first;
			return { ...ref(other), relations: round(num(r.relations)) };
		});
	const pacts = Object.values(obj(obj(g.pacts).database)).map(obj);
	const pact = (action: string, fromPlayer: boolean) =>
		pacts
			.filter((p) => str(p.action) === action)
			.filter((p) =>
				fromPlayer
					? num(obj(p.targets).first) === playerId
					: num(obj(p.targets).second) === playerId
			)
			.map((p) => ref(num(obj(p.targets)[fromPlayer ? 'second' : 'first'])));
	const igName = (id: number) => {
		const key = str(obj(obj(obj(g.interest_groups).database)[String(id)]).definition);
		return names?.laws?.names[key] ?? titleCase(strip(key, 'ig_'));
	};

	return {
		friends: relations
			.filter((r) => r.relations >= 50)
			.sort((a, b) => b.relations - a.relations)
			.slice(0, 3),
		hostile: relations.filter((r) => r.relations <= -20).sort((a, b) => a.relations - b.relations),
		rivals: pact('rivalry', true),
		separatism: pact('support_separatism', false),
		guarantors: Object.values(obj(obj(g.treaty_article_manager).database))
			.map(obj)
			.filter(
				(a) => str(a.article) === 'guarantee_independence' && num(a.target_country) === playerId
			)
			.map((a) => ref(num(a.source_country))),
		attitudes: Object.values(obj(obj(g.ai).database))
			.map(obj)
			.map((a) => ({ a, goal: obj(obj(a.country_goal)[String(playerId)]) }))
			.filter(({ goal }) => HOSTILE.has(str(goal.attitude)) || FRIENDLY.has(str(goal.attitude)))
			.map(({ a, goal }) => {
				const threat = obj(goal.threat);
				return {
					...ref(num(a.country)),
					attitude: str(goal.attitude),
					...(threat.my_sp !== undefined
						? { strength: { theirs: round(num(threat.my_sp)), yours: round(num(threat.their_sp)) } }
						: {})
				};
			})
			.sort(
				(x, y) =>
					Number(FRIENDLY.has(x.attitude)) - Number(FRIENDLY.has(y.attitude)) ||
					(y.strength?.theirs ?? 0) - (x.strength?.theirs ?? 0)
			),
		setbacks: (() => {
			const today = gameDays(str(g.date));
			const seen = new Set<string>();
			return Object.values(obj(obj(g.diplomatic_catalysts).database))
				.map(obj)
				.filter(
					(cat) =>
						SETBACKS.has(str(cat.type)) &&
						(num(cat.country) === playerId || num(cat.target_country) === playerId)
				)
				.filter((cat) => today - gameDays(str(cat.date)) <= 365)
				.map((cat) => ({
					date: str(cat.date),
					country: ref(num(cat.country) === playerId ? num(cat.target_country) : num(cat.country)),
					type: strip(str(cat.type), 'catalyst_')
				}))
				.filter((x) => {
					const k = `${x.country.tag}|${x.type}|${x.date.split('.').slice(0, 3).join('.')}`;
					if (seen.has(k)) return false;
					seen.add(k);
					return true;
				})
				.sort((a, b) => gameDays(b.date) - gameDays(a.date));
		})(),
		treatiesEnding: (() => {
			const today = gameDays(str(g.date));
			const articles = Object.values(obj(obj(g.treaty_article_manager).database)).map(obj);
			return Object.entries(obj(obj(g.treaty_manager).database))
				.map(([id, t]) => ({ id, t: obj(t) }))
				.filter(({ t }) => num(t.first_country) === playerId || num(t.second_country) === playerId)
				.map(({ id, t }) => ({
					country: ref(
						num(t.first_country) === playerId ? num(t.second_country) : num(t.first_country)
					),
					endDays:
						gameDays(str(t.binding_started_on || t.entered_into_force_on)) + num(t.binding_period),
					articles: [
						...new Set(
							articles.filter((a) => String(num(a.treaty)) === id).map((a) => str(a.article))
						)
					]
				}))
				.filter((x) => x.endDays > today && x.endDays - today <= 365)
				.sort((a, b) => a.endDays - b.endDays)
				.map((x) => ({ country: x.country, ends: dateOfDays(x.endDays), articles: x.articles }));
		})(),
		lobbies: Object.values(obj(obj(g.political_lobbies).database))
			.map(obj)
			.filter((l) => num(l.country) === playerId)
			.map((l) => ({
				target: ref(num(l.target_country)),
				pro: str(l.type) === 'lobby_pro_country',
				appeasement: round(num(l.appeasement)),
				groups: arr(l.members).map(num).map(igName)
			}))
	};
}

/** Ring buffer of weekly samples, oldest first. */
export function weeklySamples(trend: unknown): number[] {
	const weekly = obj(obj(trend).weekly);
	const samples = arr(weekly.samples).map(num);
	const start = num(weekly.sample_index) % (samples.length || 1);
	return [...samples.slice(start), ...samples.slice(0, start)];
}

/** Indexes in budget.weekly_expenses / weekly_income that are known for sure (checked, spike S6). */
const EXPENSE_INTEREST = 10;
const INCOME = { income: 1, poll: 2, tariffs: 9 } as const;

const GROUP_OF: Record<string, BudgetGroupKey> = {
	government_goods: 'government',
	government_wages: 'government',
	government_slaves: 'government',
	military_goods: 'military',
	military_wages: 'military',
	military_slaves: 'military',
	construction_goods: 'construction',
	subsidies: 'subsidies',
	subventions: 'subsidies'
};
const FIXED_COST_BUILDING =
	/^building_(government_administration|university|barrack|naval_administration|army_logistics_center|naval_logistics_center|construction_sector|port)/;

/**
 * Where the money goes and why (#53): expense groups with the buildings behind them, construction
 * versus fixed costs, extra cost of expensive inputs, the weekly trend, taxes and how long a
 * deficit can last.
 */
export function buildBudget(
	g: Json,
	c: Json,
	playerId: number,
	myStates: number[],
	goods: GoodDefinition[]
): BudgetInfo {
	const budget = obj(c.budget);
	const incomeArr = arr(budget.weekly_income).map(num);
	const expenseArr = arr(budget.weekly_expenses).map(num);
	const income = sum(incomeArr);
	const expenses = sum(expenseArr);
	const balance = income - expenses;

	const buildings = Object.values(obj(obj(g.building_manager).database))
		.map(obj)
		.filter((b) => myStates.includes(num(b.state)));
	const levels: Record<string, number> = {};
	for (const b of buildings)
		levels[str(b.building)] = (levels[str(b.building)] ?? 0) + num(b.levels);

	// Expense groups from the save's own split per building type
	const perGroup = new Map<BudgetGroupKey, Map<string, number>>();
	for (const [category, value] of Object.entries(
		obj(obj(budget.country_building_budget).expenses)
	)) {
		const key = GROUP_OF[category];
		if (!key) continue;
		const map = perGroup.get(key) ?? new Map<string, number>();
		for (const [building, amount] of Object.entries(obj(obj(value).values)))
			map.set(building, (map.get(building) ?? 0) + num(amount));
		perGroup.set(key, map);
	}
	const groups: BudgetGroup[] = [...perGroup.entries()].map(([key, map]) => ({
		key,
		perWeek: round([...map.values()].reduce((a, b) => a + b, 0)),
		buildings: [...map.entries()]
			.map(([type, perWeek]) => ({
				type: strip(type, 'building_'),
				perWeek: round(perWeek),
				levels: levels[type] ?? 0
			}))
			.filter((b) => b.perWeek > 0)
			.sort((a, b) => b.perWeek - a.perWeek)
	}));
	const interest = expenseArr[EXPENSE_INTEREST] ?? 0;
	if (interest > 0) groups.push({ key: 'interest', perWeek: round(interest), buildings: [] });
	const known = groups.reduce((a, gr) => a + gr.perWeek, 0);
	if (expenses - known > 1)
		groups.push({ key: 'other', perWeek: round(expenses - known), buildings: [] });
	const sorted = groups.filter((gr) => gr.perWeek > 0).sort((a, b) => b.perWeek - a.perWeek);
	const construction = sorted.find((gr) => gr.key === 'construction')?.perWeek ?? 0;

	// Extra cost of inputs above their base price, for buildings the state pays for
	const prices = obj(obj(budget.current_price_report).goods);
	const premium = new Map<string, { building: string; good: string; perWeek: number }>();
	for (const b of buildings) {
		if (!FIXED_COST_BUILDING.test(str(b.building))) continue;
		for (const [id, v] of Object.entries(obj(obj(b.input_goods).goods))) {
			const good = goods[Number(id)];
			const price = num(obj(prices[id]).value);
			if (!good?.cost || !price || price <= good.cost) continue;
			const k = `${str(b.building)}|${good.name}`;
			const entry = premium.get(k) ?? {
				building: strip(str(b.building), 'building_'),
				good: good.name,
				perWeek: 0
			};
			entry.perWeek += num(obj(v).value) * (price - good.cost);
			premium.set(k, entry);
		}
	}

	const taxed = new Set(arr(c.taxed_goods).map(str));
	const ai = obj(
		obj(
			Object.values(obj(obj(g.ai).database))
				.map(obj)
				.find((a) => num(a.country) === playerId)
		).spending_variables
	);
	const potential = arr(ai.potential_consumption_taxes).map(num);

	const debt = num(budget.principal);
	const credit = num(budget.credit);
	const taxIncome = incomeArr[INCOME.income] ?? 0;
	const taxPoll = incomeArr[INCOME.poll] ?? 0;
	const taxTariffs = incomeArr[INCOME.tariffs] ?? 0;

	return {
		income: round(income),
		expenses: round(expenses),
		balance: round(balance),
		construction,
		structuralBalance: round(balance + construction),
		groups: sorted,
		taxes: {
			income: round(taxIncome),
			poll: round(taxPoll),
			tariffs: round(taxTariffs),
			other: round(Math.max(0, income - taxIncome - taxPoll - taxTariffs))
		},
		pricePremium: [...premium.values()]
			.map((p) => ({ ...p, perWeek: round(p.perWeek) }))
			.filter((p) => p.perWeek > 0)
			.sort((a, b) => b.perWeek - a.perWeek)
			.slice(0, 5),
		trend: weeklySamples(budget.balance_trend).map((x) => round(x)),
		weeksToCreditLimit:
			balance < 0 && credit > debt ? Math.floor((credit - debt) / -balance) : null,
		consumptionTaxOptions: potential
			.map((perWeek, i) => ({ good: goods[i]?.name ?? '', perWeek: round(perWeek) }))
			.filter((p) => p.good && p.perWeek > 0 && !taxed.has(p.good))
			.sort((a, b) => b.perWeek - a.perWeek)
			.slice(0, 3)
	};
}

/** Goods a building makes, largest output first. */
function outputsOf(b: Json, goods: GoodDefinition[]): string[] {
	return Object.entries(obj(obj(b.output_goods).goods))
		.map(([id, v]) => ({ good: goods[Number(id)]?.name ?? '', amount: num(obj(v).value) }))
		.filter((o) => o.good && o.amount > 0)
		.sort((x, y) => y.amount - x.amount)
		.map((o) => o.good);
}

export function buildSnapshot(
	save: unknown,
	goods: GoodDefinition[] | null,
	names: GameNames | null = null
): Snapshot {
	const g = obj(save);
	const meta = obj(g.meta_data);
	const players = Object.values(obj(obj(g.player_manager).database));
	const playerId = num(obj(players[0]).country);
	const c = obj(obj(obj(g.country_manager).database)[String(playerId)]);
	const budget = obj(c.budget);
	const ps = obj(c.pop_statistics);
	const myStates = arr(c.states).map(num);
	const stateDb = obj(obj(g.states).database);
	const stateKey = (id: number) =>
		strip(str(obj(stateDb[String(id)]).region), 'STATE_').toLowerCase() || String(id);

	const income = sum(arr(budget.weekly_income));
	const expenses = sum(arr(budget.weekly_expenses));
	const debt = num(budget.principal);
	const credit = num(budget.credit);
	const population =
		num(ps.population_lower_strata) +
		num(ps.population_middle_strata) +
		num(ps.population_upper_strata);

	const buildings: BuildingInfo[] = Object.values(obj(obj(g.building_manager).database))
		.map(obj)
		.filter((b) => myStates.includes(num(b.state)) && num(b.levels) > 0)
		.map((b) => {
			const levels = num(b.levels);
			const profit = num(b.profit_after_reserves);
			return {
				type: strip(str(b.building), 'building_'),
				state: stateKey(num(b.state)),
				levels,
				staffingPct: round((num(b.staffing) / levels) * 100),
				profitPerWeek: round(profit),
				profitPerLevel: round(profit / levels),
				inputShortagePct: round(num(b.input_goods_shortage) * 100),
				...(goods ? { outputs: outputsOf(b, goods) } : {})
			};
		})
		.sort((a, b) => b.profitPerLevel - a.profitPerLevel);

	let prices: PriceInfo[] | null = null;
	if (goods) {
		prices = Object.entries(obj(obj(budget.current_price_report).goods))
			.map(([id, v]) => {
				const good = goods[Number(id)];
				const price = num(obj(v).value);
				if (!good?.cost || !price) return null;
				return {
					good: good.name,
					price: round(price, 1),
					base: good.cost,
					vsBasePct: round((price / good.cost - 1) * 100)
				};
			})
			.filter((p): p is PriceInfo => p !== null)
			.sort((a, b) => b.vsBasePct - a.vsBasePct);
	}

	const gameVersion = str(meta.version);
	const countries = obj(obj(g.country_manager).database);
	const states = myStates.map((id) => {
		const st = obj(stateDb[String(id)]);
		const sp = obj(st.pop_statistics);
		const region = str(st.region);
		const sharedWith = Object.values(stateDb)
			.map(obj)
			.filter((other) => region && str(other.region) === region && num(other.country) !== playerId)
			.map(
				(other) =>
					str(obj(countries[String(num(other.country))]).definition) || String(num(other.country))
			);
		return {
			state: stateKey(id),
			region,
			population:
				num(sp.population_lower_strata) +
				num(sp.population_middle_strata) +
				num(sp.population_upper_strata),
			unemployed: num(sp.population_unemployed_workforce),
			infrastructure: round(num(st.infrastructure)),
			infrastructureUsed: round(num(st.infrastructure_usage)),
			sharedWith: [...new Set(sharedWith)]
		};
	});
	const adjective = names?.adjectives[str(c.definition)] ?? str(meta.name);
	// As the game shows it: "Gelre", or "Belgian Gelre" for the player's part of a split state
	const stateNames = Object.fromEntries(
		states.map(({ state, region, sharedWith }) => {
			const base = names?.states[region] ?? titleCase(state);
			return [state, sharedWith.length > 0 && adjective ? `${adjective} ${base}` : base];
		})
	);

	return {
		date: str(g.date) || str(meta.game_date),
		gameVersion,
		versionTested: isTestedVersion(gameVersion),
		country: { name: str(meta.name), tag: str(c.definition) },
		economy: {
			weeklyIncome: round(income),
			weeklyExpenses: round(expenses),
			weeklyBalance: round(income - expenses),
			treasury: round(num(budget.money)),
			debt: round(debt),
			creditLimit: round(credit),
			debtPct: credit > 0 ? round((debt / credit) * 100) : 0,
			taxLevel: str(c.tax_level),
			investmentPool: round(num(budget.investment_pool)),
			investmentByBuilding: Object.entries(obj(budget.investment))
				.map(([building, v]) => ({
					building: strip(building, 'building_'),
					perWeek: round(num(v))
				}))
				.filter((i) => i.perWeek > 0)
				.sort((a, b) => b.perWeek - a.perWeek),
			constructionCostPerWeek: round(
				sum(
					Object.values(
						obj(obj(obj(obj(budget.country_building_budget).expenses).construction_goods).values)
					)
				)
			),
			gdp: round(newestOfChannel(c.gdp))
		},
		population: {
			total: population,
			standardOfLiving: round(newestOfChannel(c.avgsoltrend), 2),
			literacyPct: round(newestOfChannel(c.literacy) * 100, 1),
			radicals: num(ps.population_radicals),
			loyalists: num(ps.population_loyalists),
			radicalsPct: population ? round((num(ps.population_radicals) / population) * 100, 1) : 0,
			unemployed: num(ps.population_unemployed_workforce),
			unemployedPct: population
				? round((num(ps.population_unemployed_workforce) / population) * 100, 1)
				: 0
		},
		construction: {
			paused: c.construction_paused === true || c.construction_paused === 'yes',
			sectorLevels: sum(
				buildings.filter((b) => b.type === 'construction_sector').map((b) => b.levels)
			),
			governmentQueue: arr(obj(c.government_queue).construction_elements).map((e) => ({
				building: strip(str(obj(e).type), 'building_'),
				state: stateKey(num(obj(e).state))
			})),
			privateQueueCount: arr(obj(c.private_queue).construction_elements).length
		},
		states: states.map(({ region, ...rest }) => rest),
		stateNames,
		prices,
		buildings,
		interestGroups: Object.values(obj(obj(g.interest_groups).database))
			.map(obj)
			.filter((ig) => num(ig.country) === playerId)
			.map((ig) => ({
				group: strip(str(ig.definition), 'ig_'),
				approval: num(ig.approval),
				cloutPct: round(num(ig.clout) * 100, 1),
				influence: str(ig.influence_type)
			}))
			.sort((a, b) => b.cloutPct - a.cloutPct),
		activeLaws: Object.values(obj(obj(g.laws).database))
			.map(obj)
			.filter((l) => num(l.country) === playerId && l.active === true)
			.map((l) => strip(str(l.law), 'law_')),
		newProductionMethods: newProductionMethods(
			arr(c.new_production_methods_v2).map(str),
			Object.values(obj(obj(g.building_manager).database))
				.map(obj)
				.filter((b) => myStates.includes(num(b.state)) && num(b.levels) > 0),
			names?.productionMethods ?? null,
			stateKey
		),
		trade: goods ? buildTrade(g, c, playerId, myStates, goods, stateKey) : null,
		laws: names?.laws ? buildLaws(g, playerId, names.laws) : null,
		people:
			goods && names?.population
				? buildPeople(
						g,
						c,
						myStates,
						goods,
						names.population,
						buildings,
						Object.fromEntries(states.map((st) => [st.state, st.unemployed])),
						stateKey
					)
				: null,
		technology: names?.technology
			? buildTech(g, playerId, myStates, names.technology, names.productionMethods ?? null)
			: null,
		diplomacy: buildDiplomacy(g, playerId, names),
		budget: goods ? buildBudget(g, c, playerId, myStates, goods) : null,
		unrest: buildUnrest(g, c, myStates, names?.radicalCauses ?? null, stateKey),
		journal: Object.values(obj(obj(g.journal_entry_manager).database))
			.map(obj)
			.filter((j) => num(j.country) === playerId && j.active === true)
			.map((j) => ({
				type: str(j.type),
				value: round(num(j.baseline_value), 0),
				goal: round(num(j.goal_value), 0),
				since: str(j.date_added)
			}))
			.filter((j) => j.type !== '')
	};
}
