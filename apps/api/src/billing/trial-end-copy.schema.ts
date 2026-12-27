import { z } from 'zod';

export const TrialEndCopySchema = z.object({
  personalized: z.boolean(),
  readAs: z.string(),
  subject: z.string(),
  preheader: z.string(),
  headline: z.string(),
  headlineAccent: z.string(),
  lead: z.string(),
  body: z.array(z.string()),
  atStake: z.array(z.object({ title: z.string(), text: z.string() })),
  recommendedPlan: z.enum(['MONTHLY', 'ANNUAL']),
  planReason: z.string(),
  ctaLabel: z.string(),
  closing: z.string(),
});

export type TrialEndCopy = z.infer<typeof TrialEndCopySchema>;

const LIMITS = {
  subject: 78,
  preheader: 140,
  headline: 70,
  headlineAccent: 48,
  lead: 320,
  paragraph: 420,
  itemTitle: 48,
  itemText: 130,
  planReason: 200,
  ctaLabel: 34,
  closing: 220,
  readAs: 160,
} as const;

const BODY_ITEMS = 3;
const STAKE_ITEMS = 3;

const EMOJI = /\p{Extended_Pictographic}|\u{FE0F}|\u{200D}/gu;

export function clean(value: string, limit: number): string {
  const flat = value
    .replace(EMOJI, '')
    .replace(/[\u2014\u2013]/g, ', ')
    .replace(/\s*,\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();
  if (flat.length <= limit) return flat;
  const cut = flat.slice(0, limit);
  const space = cut.lastIndexOf(' ');
  return (space > limit * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, '');
}

export function sanitizeTrialEndCopy(copy: TrialEndCopy): TrialEndCopy {
  const body = copy.body.map((part) => clean(part, LIMITS.paragraph)).filter((part) => part.length > 0);
  const atStake = copy.atStake
    .map((item) => ({ title: clean(item.title, LIMITS.itemTitle), text: clean(item.text, LIMITS.itemText) }))
    .filter((item) => item.title.length > 0 && item.text.length > 0);
  return {
    personalized: copy.personalized,
    readAs: clean(copy.readAs, LIMITS.readAs),
    subject: clean(copy.subject, LIMITS.subject),
    preheader: clean(copy.preheader, LIMITS.preheader),
    headline: clean(copy.headline, LIMITS.headline),
    headlineAccent: clean(copy.headlineAccent, LIMITS.headlineAccent),
    lead: clean(copy.lead, LIMITS.lead),
    body: body.slice(0, BODY_ITEMS),
    atStake: atStake.slice(0, STAKE_ITEMS),
    recommendedPlan: copy.recommendedPlan,
    planReason: clean(copy.planReason, LIMITS.planReason),
    ctaLabel: clean(copy.ctaLabel, LIMITS.ctaLabel),
    closing: clean(copy.closing, LIMITS.closing),
  };
}

export function copyIsUsable(copy: TrialEndCopy): boolean {
  return (
    copy.personalized &&
    copy.subject.length >= 12 &&
    copy.headline.length >= 12 &&
    copy.headlineAccent.length >= 4 &&
    copy.lead.length >= 40 &&
    copy.body.length >= 2 &&
    copy.atStake.length >= 2 &&
    copy.ctaLabel.length >= 6
  );
}

export interface FallbackCopyInput {
  firstName: string | null;
  pageUrl: string | null;
  linkCount: number;
  trailerCount: number;
  views: number;
  trialDays: number;
}

export function fallbackTrialEndCopy(input: FallbackCopyInput): TrialEndCopy {
  const page = input.pageUrl ? input.pageUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '') : 'sua página';
  const built = input.linkCount > 0;
  const audience =
    input.views > 0
      ? `Nesses ${input.trialDays} dias, ${input.views} ${input.views === 1 ? 'pessoa abriu' : 'pessoas abriram'} ${page}.`
      : `Você montou ${page} durante o teste e ela ficou no ar esse tempo todo.`;

  return {
    personalized: false,
    readAs: '',
    subject: built ? 'Sua página sai do ar hoje' : 'Seu teste do LoopGate terminou',
    preheader: built
      ? `${page} já não abre para quem clicar. Reative em um minuto e ela volta exatamente como estava.`
      : 'Escolha um plano para abrir sua página e manter tudo no ar.',
    headline: built ? 'seu teste acabou e' : 'seu teste acabou.',
    headlineAccent: built ? 'sua página saiu do ar.' : 'Sua página espera por você.',
    lead: built
      ? `${audience} A partir de agora quem clicar no seu link não encontra mais nada. Nada foi apagado: links, capas e trailers continuam guardados, esperando você reativar.`
      : 'Sua conta continua aqui, com tudo que você configurou. Falta escolher um plano para colocar a página no ar.',
    body: [
      built
        ? `Você já fez a parte difícil: reuniu ${input.linkCount} ${input.linkCount === 1 ? 'link' : 'links'} em um endereço só e divulgou esse endereço. Quem recebeu continua clicando nele.`
        : 'O LoopGate reúne todas as suas redes em um endereço só, com capa, prévia e trailer em cada telinha.',
      'Reativar leva menos tempo do que ler este e-mail. O endereço é o mesmo, a página volta do jeito que estava e quem clicar volta a chegar onde você quer.',
    ],
    atStake: [
      {
        title: built ? `Seus ${input.linkCount} ${input.linkCount === 1 ? 'link' : 'links'} fora do ar` : 'Sua página no ar',
        text: 'O endereço continua reservado, mas abre vazio para quem clicar até você reativar.',
      },
      {
        title: input.trailerCount > 0 ? `${input.trailerCount} ${input.trailerCount === 1 ? 'trailer parado' : 'trailers parados'}` : 'Trailers com IA',
        text: 'Os mini vídeos em loop que dão movimento às telinhas param de ser exibidos e de ser gerados.',
      },
      {
        title: 'Tema e fundo personalizados',
        text: 'A identidade que você escolheu para a página deixa de aparecer para quem visita.',
      },
    ],
    recommendedPlan: 'ANNUAL',
    planReason: 'No anual você paga uma vez e não pensa mais nisso o ano inteiro.',
    ctaLabel: 'Reativar minha página',
    closing: 'Se preferir decidir depois, tudo fica guardado. Mas o endereço só volta a abrir quando você reativar.',
  };
}
