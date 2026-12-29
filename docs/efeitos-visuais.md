# Efeitos visuais

Catálogo dos efeitos visuais nomeados do proLink. O nome registrado aqui é o nome
oficial: o usuário pode se referir ao efeito por ele em qualquer conversa futura,
em qualquer dispositivo, sem precisar descrever o efeito de novo.

## gemini-filter

**O que é esse nome:** `gemini-filter` é o nome oficial do efeito de partículas de
carregamento do proLink. É o efeito que cobre a mídia enquanto algo está sendo
processado (filtro de imagem, geração de mini-trailer). Sempre que o nome
`gemini-filter` aparecer em um pedido, é desse efeito que se trata.

**Quem implementa:**

- Arquivo: `apps/web/src/app/shared/motion/gemini-filter.ts`
- Classe: `GeminiFilter` (componente standalone, `ChangeDetectionStrategy.OnPush`)
- Seletor: `app-gemini-filter`

**O que o efeito faz visualmente:**

Um véu de ruído simplex 3D animado é desenhado sobre o conteúdo, em baixa resolução
e reescalado com suavização, criando uma névoa escura que pulsa. Sobre esse véu vem
um reticulado hexagonal de partículas, cada ponto desenhado três vezes com sprites
de fósforo em três canais de cor (magenta, verde e violeta) ligeiramente deslocados
entre si. Os deslocamentos são puxados pelo mesmo campo de ruído: onde a luminância
do campo é alta, os três canais convergem e o ponto fica branco e maior; onde é
baixa, eles se separam e produzem a franja colorida. Tudo composto em `screen`, com
leve desfoque e saturação, mais `backdrop-filter` no host. Ao fim da duração, o
canvas faz fade de saída (0,32 s) e o componente emite `done`.

Com `prefers-reduced-motion: reduce` o efeito não anima: o componente apenas emite
`done` após 240 ms.

**Entradas e saídas:**

| Membro | Tipo | Padrão | Descrição |
| --- | --- | --- | --- |
| `duration` | `input<number>` | `1700` | Duração da animação em milissegundos, antes do fade de saída. |
| `done` | `output<void>` | - | Emitido quando o ciclo termina (após o fade, ou após 240 ms em movimento reduzido). |

O host já vem com `position: absolute`, `inset: 0`, `border-radius: inherit`,
`pointer-events: none` e `overflow: hidden`, então basta colocá-lo dentro de um
ancestral posicionado.

**Como usar no template:**

```ts
import { GeminiFilter } from '../motion/gemini-filter';

@Component({
  selector: 'app-exemplo',
  imports: [GeminiFilter],
  template: `
    <div class="palco">
      @if (filtrando()) {
        <app-gemini-filter [duration]="1700" (done)="aoTerminar()" />
      }
    </div>
  `,
})
export class Exemplo {}
```

Para manter o efeito visível enquanto o processamento durar mais que `duration`, o
padrão usado no projeto é recriar a instância a cada `done`, iterando sobre um
contador de ciclos:

```html
@if (filtrando()) {
  @for (cycle of cycles(); track cycle) {
    <app-gemini-filter (done)="proximoCiclo()" />
  }
}
```

**Onde ele aparece hoje:**

1. Recorte e filtro de imagem: `apps/web/src/app/shared/image-cropper/image-cropper.ts`,
   enquanto o filtro de imagem processa o recorte.
2. Carregamento do mini-trailer: `apps/web/src/app/shared/trailer-player/trailer-player.ts`
   quando já existe trailer, e `apps/web/src/app/shared/mini-screen/mini-screen.ts`
   sobre a capa estática quando o link ainda não tem trailer gerado. A folha
   `trailer-sheet` apenas passa `[filtering]="busy()"` para o `app-mini-screen`.

**Histórico:** o componente se chamava `PixelWave` (`app-pixel-wave`,
`shared/motion/pixel-wave.ts`) e foi renomeado para `GeminiFilter` sem mudança de
API nem de comportamento visual. A antiga animação de bolhas do carregamento do
mini-trailer (`ProcessingVeil`, `app-processing-veil`) foi removida do projeto.

## film-stage

**O que é esse nome:** `film-stage` é o palco do filme contínuo do modo "IA clássica" do
mini-trailer. Substituiu o formato de stories nesse modo: em vez de slides com barra de
progresso particionada, roda um único plano contínuo de no máximo 10 segundos.

**Quem implementa:**

- Componente: `apps/web/src/app/shared/trailer-film/trailer-film.ts` (classe `TrailerFilm`,
  seletor `app-trailer-film`)
- Direção em funções puras: `apps/web/src/app/shared/trailer-film/film-stage.ts`
- Guarda de contextos WebGL: `apps/web/src/app/shared/trailer-film/webgl-budget.ts`
- Trilha e sonoplastia: `apps/web/src/app/shared/film-audio/`
- Plano escrito pela IA: campo `film` do roteiro, tipos em
  `apps/web/src/app/core/api/film.types.ts` e schema em `apps/api/src/trailers/film.schema.ts`

**O que faz:** um objeto central orgânico em three.js, com vértices deslocados por ruído
simplex no vertex shader e material físico com transmissão, clearcoat e iridescência, é
iluminado pelas cores extraídas da foto de perfil. A câmera percorre uma trajetória contínua
que fecha o laço sem salto, escolhida entre oito movimentos. Os textos entram e saem por
cima, com cruzamento suave, sem corte seco. Uma camada de grão e vinheta dá textura de
película.

**Limite importante:** no máximo dois filmes com WebGL ao mesmo tempo na página, controlado
pelo orçamento de contextos. Quem não consegue vaga cai no modo estático em CSS, com os
textos ainda animando. Isso protege a página pública, que mostra muitos mini-trailers juntos.

## sound-toggle

**O que é esse nome:** `sound-toggle` é o botão de som do filme, sobreposto no canto da
telinha. Fundo liquid-glass, um clique silencia, outro devolve o áudio.

**Quem implementa:** `apps/web/src/app/shared/sound-toggle/sound-toggle.ts` (classe
`SoundToggle`, seletor `app-sound-toggle`).

**Entradas e saídas:**

| Membro | Tipo | Padrão | Descrição |
| --- | --- | --- | --- |
| `muted` | `input<boolean>` | `true` | Estado atual, controlado de fora. |
| `busy` | `input<boolean>` | `false` | Desabilita o botão com um pulso sutil. |
| `compact` | `input<boolean>` | `false` | Reduz de 34px para 28px. |
| `toggled` | `output<void>` | - | Emitido no clique. |

**A animação:** um só ícone que se transforma. Ao silenciar, as três ondas recuam em cascata
para dentro do cone e a barra de corte é desenhada de ponta a ponta com ultrapassagem
elástica. Ao religar, a barra se apaga no sentido inverso e as ondas saltam para fora, cada
uma com mola própria. Nos dois sentidos uma gota líquida atravessa o fundo e um anel de
ripple nasce no ponto exato do clique.

**Autoplay:** o filme começa sempre mudo, porque o navegador bloqueia áudio sem gesto do
usuário. O primeiro clique neste botão é o gesto que libera o contexto de áudio. A escolha
fica guardada em `localStorage` e vale para os outros filmes da sessão.
