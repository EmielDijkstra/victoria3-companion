import { describe, expect, it } from 'vitest';
import type { BuildingInfo, Snapshot } from '../snapshot';
import { belgium } from './fixtures';
import { actionPlan } from './plan';
import { calmText, planText } from './plan-texts';
import { adviseFor } from './rules';

const ranch = (state: string, profitPerLevel: number): BuildingInfo => ({
	type: 'livestock_ranch',
	state,
	levels: 2,
	staffingPct: 100,
	profitPerWeek: profitPerLevel * 2,
	profitPerLevel,
	inputShortagePct: 0,
	outputs: ['meat', 'fabric']
});

const planOf = (s: Snapshot) => actionPlan(s, adviseFor(s));

describe('actionPlan', () => {
	it('gives at most three actions', () => {
		const plan = planOf(belgium((s) => s.buildings.push(ranch('flanders', 200))));
		expect(plan.now.length).toBeGreaterThan(0);
		expect(plan.now.length).toBeLessThanOrEqual(3);
	});

	it('starts with resuming paused construction', () => {
		expect(planOf(belgium()).now[0]).toMatchObject({ id: 'resume-construction', queued: 2 });
	});

	it('expands a building that makes the dear good, where the Radicals live', () => {
		const plan = planOf(
			belgium((s) => {
				s.construction.paused = false;
				s.buildings.push(ranch('wallonia', 400), ranch('flanders', 150));
			})
		);
		expect(plan.now).toContainEqual(
			expect.objectContaining({
				id: 'make-dear-good',
				good: 'meat',
				building: 'livestock_ranch',
				state: 'flanders',
				because: 'radicals',
				radicalState: true
			})
		);
	});

	it('skips the dear good when no own building makes it', () => {
		const plan = planOf(belgium((s) => (s.construction.paused = false)));
		expect(plan.now.map((a) => a.id)).not.toContain('make-dear-good');
	});

	it('seeks the strongest protector against a hostile neighbour', () => {
		const plan = planOf(belgium((s) => (s.construction.paused = false)));
		expect(plan.now).toContainEqual(
			expect.objectContaining({
				id: 'find-protector',
				partner: 'France',
				threat: 'Netherlands',
				threatIs: 'equal',
				muchStronger: true
			})
		);
	});

	it('calls a deficit from construction far from the Credit Limit no reason to worry', () => {
		const plan = planOf(
			belgium((s) => {
				s.economy.weeklyBalance = -4000;
				s.budget!.weeksToCreditLimit = 210;
			})
		);
		expect(plan.calm).toContainEqual(
			expect.objectContaining({ id: 'building-deficit', weeksToCreditLimit: 210 })
		);
		expect(calmText(plan.calm[0], 'nl')).toContain('4 jaar');
	});

	it('slows construction when the Credit Limit is close', () => {
		const plan = planOf(
			belgium((s) => {
				s.construction.paused = false;
				s.economy.weeklyBalance = -4000;
				s.budget!.weeksToCreditLimit = 30;
			})
		);
		expect(plan.now[0]).toMatchObject({ id: 'slow-construction', weeksToCreditLimit: 30 });
	});

	it('puts a great power with protectors under no worries', () => {
		const plan = planOf(belgium());
		expect(plan.calm).toContainEqual(
			expect.objectContaining({ id: 'protected', country: 'Great Britain' })
		);
	});
});

describe('planText', () => {
	const names = { flanders: 'Flanders' };

	it('names the building, the state and the good', () => {
		const t = planText(
			{
				id: 'make-dear-good',
				good: 'fabric',
				vsBasePct: 57,
				building: 'livestock_ranch',
				state: 'flanders',
				because: 'radicals',
				needs: ['Simple Clothing', 'Heating'],
				radicalState: true
			},
			'nl',
			names
		);
		expect(t.title).toBe('Breid je Livestock Ranch in Flanders uit');
		expect(t.why).toContain('Fabric is 57% duurder');
		expect(t.steps[1]).toContain('Livestock Ranch');
	});

	it('says to build a new one when the state has none yet', () => {
		const t = planText(
			{
				id: 'expand',
				building: 'motor_industry',
				state: 'flanders',
				good: 'engines',
				vsBasePct: 43,
				profitPerLevel: 1278,
				exists: false
			},
			'en',
			names
		);
		expect(t.title).toBe('Build a Motor Industry in Flanders');
		expect(t.steps.join(' ')).not.toContain('+');
	});

	it('mentions when guarantees stop being binding', () => {
		const t = planText(
			{
				id: 'find-protector',
				partner: 'France',
				threat: 'Netherlands',
				threatIs: 'equal',
				muchStronger: true,
				guaranteesEnd: '1843.10.2'
			},
			'nl'
		);
		expect(t.why).toContain('2 oktober 1843');
		expect(t.steps.join(' ')).toContain('Defensive Pact');
	});
});
