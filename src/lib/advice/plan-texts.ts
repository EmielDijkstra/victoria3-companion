// Texts for the action plan (plan.ts), Dutch and English. Game terms stay English, as in the game.
import { formatGameDate } from '../format';
import type { Locale } from '../i18n/messages';
import type { CalmNote, PlanAction } from './plan';
import { GROUP_ACTION, GROUP_NAME, gameName, list, money } from './texts';

export interface PlanText {
	/** What to do, as an order: "Expand your Livestock Ranch in Flanders" */
	title: string;
	/** Why this, in one or two sentences */
	why: string;
	/** Steps in the game */
	steps: string[];
}

type Place = (state: string) => string;
type Writer<A> = (a: A, l: Locale, place: Place) => PlanText;
type Writers = { [I in PlanAction['id']]: Writer<Extract<PlanAction, { id: I }>> };

const expandSteps = (building: string, state: string, nl: boolean) =>
	nl
		? [
				`Klik op ${state} op de kaart en open de tab Buildings.`,
				`Klik bij ${building} op + om een level toe te voegen.`,
				'Begin met één of twee levels en kijk na een paar maanden opnieuw.'
			]
		: [
				`Click ${state} on the map and open the Buildings tab.`,
				`Click + next to ${building} to add a level.`,
				'Start with one or two levels and look again after a few months.'
			];

const buildSteps = (building: string, state: string, nl: boolean) =>
	nl
		? [
				`Klik op ${state} op de kaart en open de tab Buildings.`,
				`Kies een nieuw gebouw en zoek ${building}.`,
				'Begin met één of twee levels en kijk na een paar maanden opnieuw.'
			]
		: [
				`Click ${state} on the map and open the Buildings tab.`,
				`Choose a new building and look for ${building}.`,
				'Start with one or two levels and look again after a few months.'
			];

const THREAT_NL = {
	stronger: 'is sterker dan jij',
	equal: 'is ongeveer even sterk als jij',
	weaker: 'is iets zwakker, maar dichtbij'
};
const THREAT_EN = {
	stronger: 'is stronger than you',
	equal: 'is about as strong as you',
	weaker: 'is a little weaker, but close by'
};

const NL: Writers = {
	'resume-construction': (a) => ({
		title: 'Zet je bouwlijst weer aan',
		why: `Er wachten ${a.queued} projecten, maar er wordt niets gebouwd. Zo groeit je land niet.`,
		steps: ['Open het Construction-scherm (hamer in de onderbalk).', 'Klik op Resume.']
	}),
	'slow-construction': (a, _l, place) => ({
		title: 'Bouw minder tegelijk',
		why: `Je tekort komt door bouwen, maar over ongeveer ${a.weeksToCreditLimit} weken raak je je Credit Limit. Daarna stopt alles.`,
		steps: [
			'Open het Construction-scherm (hamer in de onderbalk).',
			a.queued.length
				? `Haal de minst nuttige projecten eruit, bijvoorbeeld ${list(
						a.queued.map((q) => `${gameName(q.building)} in ${place(q.state)}`),
						'nl'
					)}.`
				: 'Haal de minst nuttige projecten eruit.',
			'Houd projecten die winst gaan maken.'
		]
	}),
	'tax-good': (a) => ({
		title: `Zet Consumption Tax op ${gameName(a.good)}`,
		why: `Ook zonder bouwen geef je meer uit dan je verdient${a.topGroup ? `, vooral aan ${GROUP_NAME.nl[a.topGroup]}` : ''}. ${gameName(a.good)} wordt veel gekocht en is nog niet belast: dat levert snel geld op.`,
		steps: [
			'Open het Budget-scherm.',
			`Voeg bij Consumption Taxes ${gameName(a.good)} toe.`,
			'Let op: duurdere goederen verlagen de Standard of Living een beetje.'
		]
	}),
	'cut-group': (a) => ({
		title: `Bezuinig op ${GROUP_NAME.nl[a.group]}`,
		why: `Ook zonder bouwen geef je meer uit dan je verdient. ${GROUP_NAME.nl[a.group].replace(/^\w/, (c) => c.toUpperCase())} is je grootste vaste post${a.buildings.length ? ` (vooral ${list(a.buildings.map(gameName), 'nl')})` : ''}.`,
		steps: [
			GROUP_ACTION.nl[a.group] ?? 'Open het Budget-scherm en kijk welke uitgaven omlaag kunnen.'
		]
	}),
	'make-dear-good': (a, _l, place) => ({
		title: `Breid je ${gameName(a.building)} in ${place(a.state)} uit`,
		why:
			`Die maakt ${gameName(a.good)}, en ${gameName(a.good)} is ${a.vsBasePct}% duurder dan normaal. ` +
			(a.because === 'radicals'
				? `Daardoor zijn ${list(a.needs, 'nl')} duur, en dat maakt mensen Radical.`
				: `Daardoor is ${list(a.needs, 'nl')} duur voor je arbeiders.`) +
			(a.radicalState
				? ` In ${place(a.state)} wonen ook de meeste Radicals: nieuwe banen helpen daar dubbel.`
				: ''),
		steps: expandSteps(gameName(a.building), place(a.state), true)
	}),
	'find-protector': (a) => ({
		title: `Zoek steun bij ${a.partner} tegen ${a.threat}`,
		why:
			`${a.threat} staat vijandig tegenover je en ${THREAT_NL[a.threatIs]}. ` +
			`${a.partner} staat beschermend tegenover je${a.muchStronger ? ' en is veel sterker' : ''}: met hen aan je kant denkt ${a.threat} wel twee keer na.` +
			(a.guaranteesEnd
				? ` Je huidige garanties zijn vanaf ${formatGameDate(a.guaranteesEnd, 'nl')} niet meer bindend.`
				: ''),
		steps: [
			`Open het Diplomacy-scherm en klik op ${a.partner}.`,
			'Stel een verdrag voor met een Defensive Pact.',
			`Zegt ${a.partner} nee? Gebruik eerst Improve Relations en probeer het later opnieuw.`
		]
	}),
	expand: (a, l, place) => ({
		title: a.exists
			? `Breid je ${gameName(a.building)} in ${place(a.state)} uit`
			: `Bouw een ${gameName(a.building)} in ${place(a.state)}`,
		why: `Dat is je beste gebouw: ${money(a.profitPerLevel, l)} winst per level per week. ${gameName(a.good)} is ${a.vsBasePct}% duurder dan normaal, dus er is vraag genoeg.`,
		steps: (a.exists ? expandSteps : buildSteps)(gameName(a.building), place(a.state), true)
	})
};

const EN: Writers = {
	'resume-construction': (a) => ({
		title: 'Resume your construction queue',
		why: `${a.queued} projects are waiting, but nothing is being built. Your country does not grow this way.`,
		steps: ['Open the Construction screen (hammer in the bottom bar).', 'Click Resume.']
	}),
	'slow-construction': (a, _l, place) => ({
		title: 'Build less at the same time',
		why: `Your deficit comes from construction, but you reach your Credit Limit in about ${a.weeksToCreditLimit} weeks. After that everything stops.`,
		steps: [
			'Open the Construction screen (hammer in the bottom bar).',
			a.queued.length
				? `Remove the least useful projects, for example ${list(
						a.queued.map((q) => `${gameName(q.building)} in ${place(q.state)}`),
						'en'
					)}.`
				: 'Remove the least useful projects.',
			'Keep projects that will make a profit.'
		]
	}),
	'tax-good': (a) => ({
		title: `Put a Consumption Tax on ${gameName(a.good)}`,
		why: `Even without construction you spend more than you earn${a.topGroup ? `, mostly on ${GROUP_NAME.en[a.topGroup]}` : ''}. ${gameName(a.good)} is bought a lot and not taxed yet: that brings in money quickly.`,
		steps: [
			'Open the Budget screen.',
			`Add ${gameName(a.good)} under Consumption Taxes.`,
			'Mind: dearer goods lower the Standard of Living a little.'
		]
	}),
	'cut-group': (a) => ({
		title: `Cut back on ${GROUP_NAME.en[a.group]}`,
		why: `Even without construction you spend more than you earn. ${GROUP_NAME.en[a.group].replace(/^\w/, (c) => c.toUpperCase())} is your largest fixed cost${a.buildings.length ? ` (mostly ${list(a.buildings.map(gameName), 'en')})` : ''}.`,
		steps: [
			GROUP_ACTION.en[a.group] ?? 'Open the Budget screen and see which expenses can go down.'
		]
	}),
	'make-dear-good': (a, _l, place) => ({
		title: `Expand your ${gameName(a.building)} in ${place(a.state)}`,
		why:
			`It makes ${gameName(a.good)}, and ${gameName(a.good)} is ${a.vsBasePct}% dearer than normal. ` +
			(a.because === 'radicals'
				? `That makes ${list(a.needs, 'en')} dear, which turns people Radical.`
				: `That makes ${list(a.needs, 'en')} dear for your workers.`) +
			(a.radicalState
				? ` Most Radicals also live in ${place(a.state)}: new jobs there help twice.`
				: ''),
		steps: expandSteps(gameName(a.building), place(a.state), false)
	}),
	'find-protector': (a) => ({
		title: `Seek support from ${a.partner} against ${a.threat}`,
		why:
			`${a.threat} is hostile towards you and ${THREAT_EN[a.threatIs]}. ` +
			`${a.partner} is protective of you${a.muchStronger ? ' and much stronger' : ''}: with them on your side ${a.threat} will think twice.` +
			(a.guaranteesEnd
				? ` Your current guarantees stop being binding on ${formatGameDate(a.guaranteesEnd, 'en')}.`
				: ''),
		steps: [
			`Open the Diplomacy screen and click ${a.partner}.`,
			'Propose a treaty with a Defensive Pact.',
			`Does ${a.partner} say no? Use Improve Relations first and try again later.`
		]
	}),
	expand: (a, l, place) => ({
		title: a.exists
			? `Expand your ${gameName(a.building)} in ${place(a.state)}`
			: `Build a ${gameName(a.building)} in ${place(a.state)}`,
		why: `It is your best building: ${money(a.profitPerLevel, l)} profit per level per week. ${gameName(a.good)} is ${a.vsBasePct}% dearer than normal, so there is enough demand.`,
		steps: (a.exists ? expandSteps : buildSteps)(gameName(a.building), place(a.state), false)
	})
};

const WRITERS: Record<Locale, Writers> = { nl: NL, en: EN };

export function planText(
	a: PlanAction,
	l: Locale,
	stateNames: Readonly<Record<string, string>> = {}
): PlanText {
	const place: Place = (k) => stateNames[k] ?? gameName(k);
	const write = WRITERS[l][a.id] as Writer<PlanAction>;
	return write(a, l, place);
}

/** A red number the player may ignore for now, in one sentence. */
export function calmText(n: CalmNote, l: Locale): string {
	const nl = l === 'nl';
	switch (n.id) {
		case 'building-deficit': {
			const years = n.weeksToCreditLimit != null ? Math.floor(n.weeksToCreditLimit / 52) : null;
			return nl
				? `Je negatieve saldo komt door bouwen: zonder bouw hou je ${money(n.structuralBalance, l)} per week over.${years ? ` Je Credit Limit is nog ${years === 1 ? 'een jaar' : `${years} jaar`} weg.` : ''} Dat is investeren, geen lek.`
				: `Your negative balance comes from construction: without it you keep ${money(n.structuralBalance, l)} per week.${years ? ` Your Credit Limit is still ${years === 1 ? 'a year' : `${years} years`} away.` : ''} That is investing, not a leak.`;
		}
		case 'protected':
			return nl
				? `${n.country} is veel sterker en wil je in zijn invloedssfeer, maar ${list(n.protectors, 'nl')} ${n.protectors.length === 1 ? 'staat' : 'staan'} beschermend tegenover je. Geen acuut gevaar; houd die relaties goed.`
				: `${n.country} is much stronger and wants you in its sphere, but ${list(n.protectors, 'en')} ${n.protectors.length === 1 ? 'is' : 'are'} protective of you. No immediate danger; keep those relations good.`;
	}
}
