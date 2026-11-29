// Compact, source-independent picture of the player's country, built from a save.
// The advice rules only look at this, never at the raw save. Field paths: docs/save-structuur.md.

/** Game versions the extractor was checked against. Newer versions still work, with a warning. */
export const TESTED_VERSIONS = ['1.13', '1.15'];

export interface PriceInfo {
	good: string;
	price: number;
	base: number;
	/** Price compared to the base price, in percent: +56 = 56% more expensive */
	vsBasePct: number;
}

export interface BuildingInfo {
	/** Building type without prefix, e.g. "paper_mill" */
	type: string;
	/** State key without prefix, e.g. "flanders" */
	state: string;
	levels: number;
	staffingPct: number;
	profitPerWeek: number;
	profitPerLevel: number;
	inputShortagePct: number;
	/** Goods the building makes, largest output first (keys such as "fabric"); missing without the goods list */
	outputs?: string[];
}

export interface StateInfo {
	state: string;
	population: number;
	unemployed: number;
	infrastructure: number;
	infrastructureUsed: number;
	/**
	 * Tags of other countries that own part of the same state region ("split state"), e.g. ["NET"]
	 * for Belgium's part of Gelre. The game shows the same name for every part.
	 */
	sharedWith: string[];
}

/** An active journal entry of the player: what the game asks for right now. */
export interface JournalProgress {
	/** e.g. je_tutorial_grow_gdp */
	type: string;
	/** Progress towards the goal, when the entry has one (both 0 otherwise) */
	value: number;
	goal: number;
	/** Date the entry was added */
	since: string;
}

/** A production method the game just unlocked, and the player's buildings that could use it. */
export interface NewProductionMethod {
	/** e.g. pm_bessemer_process */
	pm: string;
	/** As the game shows it, e.g. "Bessemer Process" */
	name: string;
	buildings: { type: string; state: string; levels: number }[];
}

/** One good the player's states trade on the world market (spike S6). */
export interface TradedGood {
	good: string;
	/** Net volume over the player's states: + export, − import */
	net: number;
	localPrice: number;
	/** Newest world market price sample; 0 when unknown */
	worldPrice: number;
	/** Base price from the game files; 0 when unknown */
	base: number;
	/** Policy as in the save, e.g. "low_tariffs", "high_subventions"; "" = none set */
	importPolicy: string;
	exportPolicy: string;
	/** Output of the player's own buildings per week */
	produced: number;
}

export interface TradeInfo {
	/** Trade Capacity per state that has some (from Trade Centers) */
	states: { state: string; capacity: number; used: number }[];
	/** Largest imports first */
	goods: TradedGood[];
	/** Tags of countries with a trade privilege treaty */
	partners: string[];
	tradeCenters: {
		levels: number;
		revenue: number;
		tariffs: number;
		subventions: number;
		profit: number;
	};
}

export type Stance =
	'strongly_approve' | 'approve' | 'neutral' | 'disapprove' | 'strongly_disapprove';

/** What one interest group thinks of a law (from its ideologies). */
export interface LawStance {
	/** Interest group key without prefix, e.g. "landowners" */
	ig: string;
	name: string;
	stance: Stance;
	cloutPct: number;
}

export interface LawOption {
	law: string;
	name: string;
	/** Clout-weighted stance of all interest groups: −2 (all strongly against) … +2 */
	support: number;
	/** Interest groups that are not neutral, most clout first */
	stances: LawStance[];
	/** The game sets extra conditions the overlay cannot check */
	conditions: boolean;
}

export interface LawGroupInfo {
	group: string;
	name: string;
	active: string;
	activeName: string;
	activeSupport: number;
	/** Unlocked alternatives, best supported first */
	options: LawOption[];
}

/** A basic need of the lower strata and how expensive it is in the player's market. */
export interface NeedPrice {
	need: string;
	name: string;
	/** Weighted price of the goods that fill the need, against their base prices */
	vsBasePct: number;
	goods: { good: string; vsBasePct: number }[];
}

export interface PeopleInfo {
	/** Workforce per profession, largest first */
	professions: { type: string; workforce: number }[];
	/** Basic needs of workers and peasants, most expensive first */
	needs: NeedPrice[];
	/** Average food security per state (0–1, weighted by workforce) */
	foodSecurity: { state: string; value: number }[];
	/** Buildings that stay half empty while their state has unemployed people */
	understaffed: {
		type: string;
		state: string;
		levels: number;
		staffingPct: number;
		stateUnemployed: number;
	}[];
}

/** A technology the player can research now, and what it unlocks for their own buildings. */
export interface TechSuggestion {
	tech: string;
	name: string;
	/** Production methods it unlocks for building types the player has, with their levels */
	unlocks: { pm: string; building: string; levels: number }[];
	/** Total building levels that profit */
	levels: number;
}

export interface TechInfo {
	/** Technology being researched; null when nothing is */
	researching: { tech: string; name: string } | null;
	/** Names of technologies spreading to the player from other countries */
	spreading: string[];
	/** Technologies that can be researched now and help the player's buildings, best first (max 3) */
	suggestions: TechSuggestion[];
}

/** Another country, as the game names it. */
export interface CountryRef {
	tag: string;
	name: string;
}

/** Where the Radicals are and why they became Radical (#56). */
export interface UnrestInfo {
	radicals: number;
	radicalsPct: number;
	/** Radicals now minus about a year ago; null when the save has no such history */
	yearChange: number | null;
	/** Causes of new Radicals over the past year, largest first, from the save's own breakdown */
	causes: { cause: string; sharePct: number }[];
	states: { state: string; sharePct: number }[];
	professions: { type: string; sharePct: number }[];
	cultures: { culture: string; sharePct: number; primary: boolean }[];
	/** Share of the Radicals who have no job */
	unemployedSharePct: number;
}

/** How another country stands towards the player (from its AI). */
export interface Attitude extends CountryRef {
	attitude: string;
	/** Military strength of that country and of the player, as the AI sees it */
	strength?: { theirs: number; yours: number };
}

export interface DiplomacyInfo {
	/** Best relations (from +50), best first, max 3 */
	friends: (CountryRef & { relations: number })[];
	/** Worst relations (−20 or lower), worst first */
	hostile: (CountryRef & { relations: number })[];
	/** Countries the player declared rivals */
	rivals: CountryRef[];
	/** Countries that support separatism in the player's country */
	separatism: CountryRef[];
	/** Countries that guarantee the player's independence */
	guarantors: CountryRef[];
	/** Countries with a notable attitude (hostile or protective), most dangerous first */
	attitudes: Attitude[];
	/** Things that hurt relations in the past year, newest first */
	setbacks: { date: string; country: CountryRef; type: string }[];
	/** Treaties whose binding period ends within a year */
	treatiesEnding: { country: CountryRef; ends: string; articles: string[] }[];
	/** Interest group lobbies about another country */
	lobbies: { target: CountryRef; pro: boolean; appeasement: number; groups: string[] }[];
}

export type BudgetGroupKey =
	'military' | 'government' | 'construction' | 'interest' | 'subsidies' | 'other';

/** One group of weekly expenses and the building types behind it. */
export interface BudgetGroup {
	key: BudgetGroupKey;
	perWeek: number;
	/** Building types with their cost per week and levels, most expensive first */
	buildings: { type: string; perWeek: number; levels: number }[];
}

/** One budget record per save, kept locally per campaign to see what changed (#12). */
export interface BudgetRecord {
	date: string;
	balance: number;
	groups: Partial<Record<BudgetGroupKey, number>>;
}

export interface BudgetInfo {
	income: number;
	expenses: number;
	balance: number;
	/** Construction goods per week (spending that stops when construction stops) */
	construction: number;
	/** Balance without construction: what the fixed costs leave */
	structuralBalance: number;
	/** Expense groups, largest first */
	groups: BudgetGroup[];
	/** Taxes per week */
	taxes: { income: number; poll: number; tariffs: number; other: number };
	/** Extra cost because inputs of government and military buildings cost more than base */
	pricePremium: { building: string; good: string; perWeek: number }[];
	/** Weekly balance, oldest first (about 30 weeks) */
	trend: number[];
	/** With a deficit: weeks until the debt reaches the credit limit; null otherwise */
	weeksToCreditLimit: number | null;
	/** Untaxed goods with the most consumption tax potential per week (max 3) */
	consumptionTaxOptions: { good: string; perWeek: number }[];
	/** The record of the previous save of this campaign, when the app has one */
	previous?: BudgetRecord;
}

export interface Snapshot {
	date: string;
	gameVersion: string;
	/** false when the version is not one we tested: numbers may be off */
	versionTested: boolean;
	country: { name: string; tag: string };
	economy: {
		weeklyIncome: number;
		weeklyExpenses: number;
		weeklyBalance: number;
		treasury: number;
		debt: number;
		creditLimit: number;
		/** Debt as percent of the credit limit */
		debtPct: number;
		taxLevel: string;
		investmentPool: number;
		/** Where private construction spends the Investment Pool, per week, largest first */
		investmentByBuilding: { building: string; perWeek: number }[];
		constructionCostPerWeek: number;
		/** Latest GDP sample (about every 4 weeks, may lag the live value) */
		gdp: number;
	};
	population: {
		total: number;
		standardOfLiving: number;
		literacyPct: number;
		radicals: number;
		loyalists: number;
		radicalsPct: number;
		unemployed: number;
		unemployedPct: number;
	};
	construction: {
		paused: boolean;
		sectorLevels: number;
		governmentQueue: { building: string; state: string }[];
		privateQueueCount: number;
	};
	states: StateInfo[];
	/**
	 * Names as the game shows them, per state key. A split state gets the country adjective,
	 * e.g. gelre → "Belgian Gelre". Falls back to a title-cased key without game files.
	 */
	stateNames: Record<string, string>;
	/** Prices in the player's market; null when the goods list from the game files was not available */
	prices: PriceInfo[] | null;
	buildings: BuildingInfo[];
	interestGroups: { group: string; approval: number; cloutPct: number; influence: string }[];
	activeLaws: string[];
	/** Newly unlocked production methods the player's buildings could switch to */
	newProductionMethods: NewProductionMethod[];
	/** Trade on the world market; null without the goods list from the game files */
	trade: TradeInfo | null;
	/** Law groups with their current law and unlocked alternatives; null without game files */
	laws: LawGroupInfo[] | null;
	/** Professions, basic needs and staffing; null without the game files */
	people: PeopleInfo | null;
	/** Research; null without the game files */
	technology: TechInfo | null;
	/** Relations, rivals, guarantees and lobbies */
	diplomacy: DiplomacyInfo;
	/** Budget diagnosis; null without the goods list from the game files */
	budget: BudgetInfo | null;
	/** Radicals: where and why; null when the save has no breakdown */
	unrest: UnrestInfo | null;
	/** Active journal entries, oldest first */
	journal: JournalProgress[];
}

/** "1.15.1" → tested if "1.15" is in the list */
export function isTestedVersion(version: string): boolean {
	return TESTED_VERSIONS.some((v) => version === v || version.startsWith(`${v}.`));
}
