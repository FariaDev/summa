# Estado do redesign e do app novo

Atualizado em 24/12/2026.

## Onde está cada coisa

| O quê | Repositório | Branch |
| --- | --- | --- |
| App novo (Tauri), em `summa-nativo/tauri` | `FariaDev/Experimentos` | `claude/versao-final` |
| Site novo, README, guia de voz e desenho | `FariaDev/summa` | `claude/summa-visual-redesign-629b5e` |
| App publicado (Electron 1.5.3) | `FariaDev/summa` | `main` |

## Regras

- Não mexer em `main` nem na tag 1.5.3 sem o ok do dono.
- O site vai ao ar sozinho quando `site/` entra em `main`. Ele só sai junto com o app novo.
- Repositórios públicos: nada de captura, material de curso, caminho pessoal, credencial ou conversa. Use só material inventado.
- O app de teste abre por `scripts/isolamento-captura.mjs`, nunca nas pastas de dados reais.
- Aviso do app nunca obriga: um por vez, no mesmo lugar, dispensar cala, dá para desligar, nenhum na aba Livre.

## Feito

- Redesenho, busca dentro do texto das conversas, relógio opcional no simulado com tempo por questão.
- Revisão dos textos em português e inglês. A tag local `copy-revisado` marca o último commit revisado, e a próxima revisão é só a diferença desde ela. O guia está em `docs/GUIA-DE-VOZ.md`.
- Correções a partir de uma revisão externa das instruções do tutor e das telas.

## Fila

1. Resumo dos meus erros antes da prova.
2. Aviso claro de sem internet; exportar o Caderno para o Anki; seguir "aumentar contraste" do sistema; texto mais espaçado; dividir `shim-boot.mjs`.
3. Enxugar os textos das ferramentas do tutor, com a prova de 35 questões.
4. Leitura de livros em tela cheia: desenhos antes de programar.
5. Teste do Darkline contra o leitor atual; PDF com texto justificado; cena do tutor; mais figuras de matéria.
6. Caça a erros com o Tear; Windows e Linux em máquina de verdade; vídeo do site.

## Só no lançamento

- README e SETUP ainda descrevem o Electron: trocar quando o app novo virar o oficial.
