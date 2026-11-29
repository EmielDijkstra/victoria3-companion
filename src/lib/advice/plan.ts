// Action plan: from all advice, at most three things to do now, in order, each with a real target
// from the save (which building, in which state, with which country). Plus the red numbers the
// player may ignore for now, and why. Texts: plan-texts.ts.
import type { BudgetGroupKey, BuildingInfo, Snapshot } from '../snapshot';
import { isProducer, type Advice } from './rules';

export type PlanAction =
	| { id: 'resume-construction'; queued: number }
	| {
			/** Deficit from construction and the Credit Limit is close: build less at the same time */
			id: 'slow-construction';
			weeksToCreditLimit: number;
			queued: { building: string; state: string }[];
	  }
	| { id: 'tax-good'; good: string; topGroup?: BudgetGroupKey }
	| { id: 'cut-group'; group: BudgetGroupKey; buildings: string[] }
	| {
			/** Expand a building that makes a good that is too dear */
			id: 'make-dear-good';
			good: string;
			vsBasePct: number;
			building: string;
			state: string;
			because: 'radicals' | 'needs';
			/** Needs the good is part of, e.g. Simple Clothing */
			needs: string[];
			/** The state is also where most Radicals live */
			radicalState: boolean;
	  }
	| {
			/** Get a strong protector on your side against a hostile country */
			id: 'find-protector';
			partner: string;
			threat: string;
			/** How the hostile country compares to the player */
			threatIs: 'stronger' | 'equal' | 'weaker';
			/** The protector is at least twice as strong as the threat */
			muchStronger: boolean;
			/** Date your current guarantees stop being binding */
			guaranteesEnd?: string;
	  }
	| {
			id: 'expand';
			building: string;
			state: string;
			good: string;
			vsBasePct: number;
			profitPerLevel: number;
			/** The player already has this building in the state (else: build a new one) */
			exists: boolean;
	  };

export type CalmNote =
	| { id: 'building-deficit'; structuralBalance: number; weeksToCreditLimit: number | null }
	| { id: 'protected'; country: string; protectors: string[] };

export interface ActionPlan {
	now: PlanAction[];
	calm: CalmNote[];
}

const MAX_ACTIONS = 3;

type Of<I extends Advice['id']> = Extract<Advice, { id: I }>;
const find = <I extends Advice['id']>(advice: Advice[], id: I) =>
	advice.find((a): a is Of<I> => a.id === id);

/** The best of the player's own buildings that makes this good, preferring the given state. */
function producerOf(s: Snapshot, good: string, preferState?: string): BuildingInfo | undefined {
	return s.buildings
		.filter((b) => isProducer(b) && b.profitPerLevel > 0 && b.outputs?.includes(good))
		.sort(
			(a, b) =>
				Number(b.state === preferState) - Number(a.state === preferState) ||
				b.profitPerLevel - a.profitPerLevel
		)[0];
}

export function actionPlan(s: Snapshot, advice: Advice[]): ActionPlan {
	const now: PlanAction[] = [];
	const calm: CalmNote[] = [];
	const add = (a: PlanAction | undefined) => {
		if (!a || now.length >= MAX_ACTIONS) return;
		const key = (x: PlanAction) => ('building' in x ? `${x.building}@${x.state}` : x.id);
		if (!now.some((x) => key(x) === key(a))) now.push(a);
	};

	// 1. Money: construction stopped, or a deficit that will hurt
	const paused = find(advice, 'construction-paused');
	if (paused) add({ id: 'resume-construction', queued: paused.queued });

	const deficit = find(advice, 'deficit');
	if (deficit) {
		const fromBuilding = (deficit.construction ?? 0) > 0 && (deficit.structuralBalance ?? -1) >= 0;
		const weeks = deficit.weeksToCreditLimit ?? null;
		if (fromBuilding && weeks !== null && weeks < 52)
			add({
				id: 'slow-construction',
				weeksToCreditLimit: weeks,
				queued: s.construction.governmentQueue.slice(-2).reverse()
			});
		else if (fromBuilding)
			calm.push({
				id: 'building-deficit',
				structuralBalance: deficit.structuralBalance ?? 0,
				weeksToCreditLimit: weeks
			});
		else if (deficit.taxOption)
			add({ id: 'tax-good', good: deficit.taxOption, topGroup: deficit.topGroup?.key });
		else if (deficit.topGroup)
			add({
				id: 'cut-group',
				group: deficit.topGroup.key,
				buildings: deficit.topGroup.buildings
			});
	}

	// 2. Radicals from a dear basic good: make more of it, where the Radicals live
	const radicals = find(advice, 'radicals-cause');
	if (radicals?.dearGood) {
		const where = radicals.state?.state;
		const b = producerOf(s, radicals.dearGood.good, where);
		if (b)
			add({
				id: 'make-dear-good',
				good: radicals.dearGood.good,
				vsBasePct: radicals.dearGood.vsBasePct,
				building: b.type,
				state: b.state,
				because: 'radicals',
				needs: radicals.dearGood.needs,
				radicalState: b.state === where
			});
	}

	// 3. A hostile neighbour: a strong protector on your side
	const hostile = find(advice, 'hostile-neighbour');
	const pressure = find(advice, 'great-power-pressure');
	const ending = find(advice, 'treaty-ending');
	const protectors = (s.diplomacy?.attitudes ?? [])
		.filter((a) => a.attitude === 'protective')
		.sort((a, b) => (b.strength?.theirs ?? 0) - (a.strength?.theirs ?? 0));
	if (hostile) {
		const partner = protectors.find((p) => p.name !== hostile.country);
		if (partner)
			add({
				id: 'find-protector',
				partner: partner.name,
				threat: hostile.country,
				threatIs:
					hostile.theirs >= hostile.yours * 1.25
						? 'stronger'
						: hostile.theirs >= hostile.yours * 0.8
							? 'equal'
							: 'weaker',
				muchStronger: (partner.strength?.theirs ?? 0) >= hostile.theirs * 2,
				...(ending?.articles.includes('guarantee_independence')
					? { guaranteesEnd: ending.ends }
					: {})
			});
	}
	if (pressure && pressure.protectors.length > 0)
		calm.push({ id: 'protected', country: pressure.country, protectors: pressure.protectors });

	// 4. Dear basic needs (not already covered by the Radicals step)
	const needs = find(advice, 'dear-basic-needs');
	const dear = needs?.goods.find((g) => g.vsBasePct >= 25);
	if (needs && dear) {
		const b = producerOf(s, dear.good, radicals?.state?.state);
		if (b)
			add({
				id: 'make-dear-good',
				good: dear.good,
				vsBasePct: dear.vsBasePct,
				building: b.type,
				state: b.state,
				because: 'needs',
				needs: [needs.need],
				radicalState: false
			});
	}

	// 5. Grow: the most profitable building whose good is scarce
	const best = find(advice, 'expand-best');
	if (best) {
		add({
			id: 'expand',
			building: best.building,
			state: best.targetState,
			good: best.good,
			vsBasePct: best.vsBasePct,
			profitPerLevel: best.profitPerLevel,
			exists: s.buildings.some((b) => b.type === best.building && b.state === best.targetState)
		});
	}

	return { now, calm };
}
