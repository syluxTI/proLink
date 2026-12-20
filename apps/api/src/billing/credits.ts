import { formatBrl } from './plans.js';

export interface CreditPack {
  id: string;
  amountCents: number;
  amountLabel: string;
  reachPeople: number;
  highlight: boolean;
}

export interface CreditCatalog {
  packs: CreditPack[];
  reachPerBrl: number;
  channels: string[];
}

const PACK_AMOUNTS: { amountCents: number; highlight: boolean }[] = [
  { amountCents: 2000, highlight: false },
  { amountCents: 5000, highlight: true },
  { amountCents: 10000, highlight: false },
  { amountCents: 20000, highlight: false },
];

const CHANNELS = ['GOOGLE_ADS', 'YOUTUBE', 'INSTAGRAM', 'FACEBOOK'];

export function estimatedReach(amountCents: number, reachPerBrl: number): number {
  return Math.round(((amountCents / 100) * reachPerBrl) / 100) * 100;
}

export function creditCatalog(reachPerBrl: number): CreditCatalog {
  return {
    packs: PACK_AMOUNTS.map(({ amountCents, highlight }) => ({
      id: `credit-${amountCents}`,
      amountCents,
      amountLabel: formatBrl(amountCents),
      reachPeople: estimatedReach(amountCents, reachPerBrl),
      highlight,
    })),
    reachPerBrl,
    channels: CHANNELS,
  };
}

export function findCreditPack(id: string, reachPerBrl: number): CreditPack | null {
  return creditCatalog(reachPerBrl).packs.find((pack) => pack.id === id) ?? null;
}
