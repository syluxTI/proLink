# proLink

## Nomes de efeitos visuais

- **gemini-filter**: nome oficial do efeito de partículas de carregamento (véu de
  ruído simplex com reticulado de partículas em três canais de cor). Implementado em
  `apps/web/src/app/shared/motion/gemini-filter.ts` (classe `GeminiFilter`, seletor
  `app-gemini-filter`). Usado no recorte/filtro de imagem e no carregamento do
  mini-trailer. Detalhes, API e exemplos em `docs/efeitos-visuais.md`.
- **film-stage**: palco do filme contínuo do modo "IA clássica" do mini-trailer, em three.js,
  com trilha e sonoplastia sintetizadas na Web Audio API. Implementado em
  `apps/web/src/app/shared/trailer-film/` e `apps/web/src/app/shared/film-audio/`.
- **sound-toggle**: botão de som liquid-glass sobreposto ao filme, em
  `apps/web/src/app/shared/sound-toggle/sound-toggle.ts`.
