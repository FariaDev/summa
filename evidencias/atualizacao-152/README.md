# Atualização da 1.5.2 — evidência

Capturas da Mesa atual aberta sobre um runtime montado como a 1.5.2 deixaria
(config com `engine`/`claudePath` antigos, descritor Claude como sessão salva,
lateral Claude e diário de promoção interrompido), pelo teste
`desk/tests/atualizacao-152-ui.mjs`:

- `atualizacao-152-historico-claro.png` — a biblioteca lista a sessão nova no
  OpenCode e a sessão Claude antiga (“Como resolvo a lista? · Claude Code”).
- `atualizacao-152-legada-claro.png` — a sessão antiga aberta só para leitura,
  com o histórico legível e o caminho para continuar no OpenCode.
- `atualizacao-152-legada-escuro.png` — a mesma sessão no tema escuro.

Nenhuma captura mostra caminho pessoal: o runtime é temporário, a matéria é
sintética e o motor é o fake dos testes.
