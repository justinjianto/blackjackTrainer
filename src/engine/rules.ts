import type { RulePresetId, RulesConfig } from './types';

export interface RulePresetMeta {
  id: Exclude<RulePresetId, 'custom'>;
  name: string;
  subtitle: string;
  config: RulesConfig;
}

export const RULE_PRESETS: Record<Exclude<RulePresetId, 'custom'>, RulePresetMeta> = {
  vegas_strip_6d: {
    id: 'vegas_strip_6d',
    name: 'Vegas Strip (6-Deck)',
    subtitle: 'Common Strip mid-limit table: 3:2, H17, DAS, Late Surrender',
    config: {
      presetId: 'vegas_strip_6d',
      decks: 6,
      dealerHitsSoft17: true,
      blackjackPayout: '3:2',
      doubleAfterSplit: true,
      lateSurrender: true,
      resplitAces: false,
      maxSplitHands: 4,
      penetration: 0.75,
      trueCountMethod: 'floor',
    },
  },
  vegas_s17_6d: {
    id: 'vegas_s17_6d',
    name: 'Vegas S17 (6-Deck)',
    subtitle: 'High-limit / favorable Strip shoe: Dealer stands on Soft 17',
    config: {
      presetId: 'vegas_s17_6d',
      decks: 6,
      dealerHitsSoft17: false,
      blackjackPayout: '3:2',
      doubleAfterSplit: true,
      lateSurrender: true,
      resplitAces: false,
      maxSplitHands: 4,
      penetration: 0.75,
      trueCountMethod: 'floor',
    },
  },
  vegas_double_deck: {
    id: 'vegas_double_deck',
    name: 'Vegas Double Deck',
    subtitle: 'Classic 2-deck pitch game: 3:2, H17, DAS, no Surrender',
    config: {
      presetId: 'vegas_double_deck',
      decks: 2,
      dealerHitsSoft17: true,
      blackjackPayout: '3:2',
      doubleAfterSplit: true,
      lateSurrender: false,
      resplitAces: false,
      maxSplitHands: 4,
      penetration: 0.65,
      trueCountMethod: 'floor',
    },
  },
};

export const DEFAULT_RULES: RulesConfig = { ...RULE_PRESETS.vegas_strip_6d.config };

export function formatRulesBadge(rules: RulesConfig): string {
  const parts = [
    `${rules.decks}D`,
    rules.dealerHitsSoft17 ? 'H17' : 'S17',
    rules.blackjackPayout,
    rules.doubleAfterSplit ? 'DAS' : 'NDAS',
  ];
  if (rules.lateSurrender) parts.push('LS');
  if (rules.resplitAces) parts.push('RSA');
  return parts.join(' · ');
}

/**
 * Educational approximate house edge (%) using standard Wizard of Odds rule deltas.
 * Base: 6-deck, S17, 3:2, DAS, no LS, no RSA ~= 0.43%.
 */
export function estimateHouseEdgePct(rules: RulesConfig): number {
  let edge = 0.43;

  // Deck adjustments relative to 6-deck
  if (rules.decks === 1) edge -= 0.47;
  else if (rules.decks === 2) edge -= 0.19;
  else if (rules.decks === 8) edge += 0.02;

  if (rules.dealerHitsSoft17) edge += 0.22;
  if (rules.blackjackPayout === '6:5') edge += 1.39;
  if (!rules.doubleAfterSplit) edge += 0.14;
  if (rules.lateSurrender) edge -= 0.08;
  if (rules.resplitAces) edge -= 0.07;

  return Math.round(edge * 100) / 100;
}
