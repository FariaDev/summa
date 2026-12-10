# Atualização da 1.5.2 — evidência

Capturas da Mesa aberta sobre um runtime montado como a 1.5.2 deixaria
(config com `engine`/`claudePath` antigos, descritor Claude como sessão salva,
lateral Claude e diário de promoção interrompido), pelo teste
`desk/tests/atualizacao-152-ui.mjs`. A tela não muda nesta PR (o que muda é o
código morto por trás dela), então o par antes/depois é o mesmo cenário sobre
o código base e sobre o código novo:

- `antes-historico-claro.png` — antes (código base): a biblioteca já listava a
  sessão Claude antiga sobre o estado 1.5.2.
- `atualizacao-152-historico-claro.png` — depois: a mesma biblioteca.

- `atualizacao-152-historico-claro.png` — a biblioteca lista a sessão nova no
  OpenCode e a sessão Claude antiga (“Como resolvo a lista? · Claude Code”).
- `atualizacao-152-legada-claro.png` — a sessão antiga aberta só para leitura,
  com o histórico legível e o caminho para continuar no OpenCode.
- `atualizacao-152-legada-escuro.png` — a mesma sessão no tema escuro.

Nenhuma captura mostra caminho pessoal: o runtime é temporário, a matéria é
sintética e o motor é o fake dos testes.
