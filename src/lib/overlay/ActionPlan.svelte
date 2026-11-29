<script lang="ts">
	import { minorVersion } from '../advice/texts';
	import type { ActionPlan } from '../advice/plan';
	import { calmText, planText } from '../advice/plan-texts';
	import { locale } from '../i18n/locale.svelte';
	import GameText from './GameText.svelte';

	let {
		plan,
		stateNames = {},
		gameVersion
	}: {
		plan: ActionPlan;
		stateNames?: Readonly<Record<string, string>>;
		gameVersion: string;
	} = $props();
	const t = $derived(locale.t);
	const lang = $derived(locale.current);
</script>

{#if plan.now.length > 0}
	<div class="band">{t.sectionPlan}</div>
	<p class="mb-2 text-[14px] leading-snug text-ink-dim">{t.planIntro}</p>
	<ol class="flex flex-col gap-2.5" data-plan>
		{#each plan.now as action, i (action.id + i)}
			{@const text = planText(action, lang, stateNames)}
			<li class="step" data-plan-action={action.id}>
				<div class="grid grid-cols-[26px_1fr] items-start gap-2">
					<span class="num">{i + 1}</span>
					<div class="flex flex-col gap-1">
						<div class="text-[17px] leading-tight font-bold text-ink-strong">
							<GameText text={text.title} />
						</div>
						<p class="text-[15px] leading-snug"><GameText text={text.why} /></p>
						<details>
							<summary>{t.howTo}</summary>
							<ol class="mt-1.5 list-decimal pl-5 text-[15px] leading-snug">
								{#each text.steps as step, s (s)}
									<li><GameText text={step} /></li>
								{/each}
							</ol>
							<p class="how-version">{t.howToUnchecked(minorVersion(gameVersion))}</p>
						</details>
					</div>
				</div>
			</li>
		{/each}
	</ol>
{/if}

{#if plan.calm.length > 0}
	<div class="band">{t.sectionCalm}</div>
	<ul class="flex flex-col gap-1.5" data-calm>
		{#each plan.calm as note (note.id)}
			<li class="calm text-[15px] leading-snug"><GameText text={calmText(note, lang)} /></li>
		{/each}
	</ul>
{/if}

<style>
	.band {
		margin: 12px -6px 10px;
		padding: 2px 8px;
		font-size: 16px;
		font-weight: 500;
		color: var(--color-ink-strong);
		background: linear-gradient(
			90deg,
			var(--color-band) 0%,
			rgba(91, 39, 48, 0.55) 55%,
			transparent
		);
	}
	.step {
		padding: 8px 8px 8px 6px;
		border-left: 3px solid var(--color-warn);
		background: rgba(255, 240, 200, 0.04);
		border-radius: 0 4px 4px 0;
	}
	.num {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		margin-top: 1px;
		border-radius: 50%;
		font-size: 14px;
		font-weight: 700;
		color: #1d1a15;
		background: var(--color-warn);
	}
	.calm {
		padding-left: 12px;
		border-left: 3px solid var(--color-good);
	}
	summary {
		display: inline-block;
		list-style: none;
		cursor: pointer;
		padding: 2px 10px;
		border: 1px solid var(--color-button-edge);
		border-radius: 4px;
		background: linear-gradient(180deg, var(--color-button-top), var(--color-button-bottom));
		color: #f1f4e4;
		font: 500 14.5px/1.5 var(--font-serif);
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary:hover {
		filter: brightness(1.12);
	}
	.how-version {
		margin-top: 6px;
		font-size: 13.5px;
		line-height: 1.35;
		color: var(--color-ink-dim);
	}
</style>
