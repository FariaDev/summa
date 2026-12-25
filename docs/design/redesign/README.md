# Redesign da Summa: guia para implementar

Desenho da rodada 10, feito sobre a 1.5.3. Nada foi aplicado em `desk/` nem em `site/`.

- [`../redesign-comportamento.md`](../redesign-comportamento.md): o que muda no que o app faz. **Leia antes de qualquer fatia.**
- [`para-revisar.md`](para-revisar.md): decisões que o Lucas ainda pode derrubar.
- [`tokens.css`](tokens.css): valores finais com os nomes do `desk/style.css`.
- [`prototipo/`](prototipo/): as telas funcionando.

`docs/design/DECISOES.md` continua valendo até o Lucas aprovar este guia. Quando ele aprovar, a primeira fatia atualiza aquele arquivo: fonte, cantos, acento, ícone e abas mudam.

## Ver o protótipo

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory docs/design/redesign/prototipo
```

Abra `http://127.0.0.1:8080/?n=Mesa10`. O estado vai na URL. A fonte vem do Google Fonts, então precisa de internet.

| Quero ver | URL |
| --- | --- |
| Mesa clara, Minimal | `?n=Mesa10&tema=claro&lay=min` |
| PDF com sumário aberto | `?n=Mesa10&ver=a&menu=ai` |
| Conversa longa em tela cheia | `?n=Mesa10&cheia=true&tutor=longa&sessao=2` |
| Caderno, Livros, Plano, Estatísticas | `ver=cad`, `ver=liv`, `ver=pla`, `ver=pla&plano=e` |
| Livro aberto, exercícios | `ver=liv&livro=true`, e `&pagina=98` |
| Configurações | `ver=cfg&sec=` `ap` `mat` `tut` `lei` `esc` `ace` `ata` `dad` `sob` |
| Prova e nota | `ver=sim&tutor=prova`, `ver=sim&tutor=nota` |
| Tutor com problema | `tutor=` `des` `lig` `err` `net` `ret` `vel` |
| Menus | `menu=` `mt` tutor, `mo` modelo, `cl` clipe, `ju` vai junto, `ca` calculadora, `abre` + |
| Diálogos | `dlg=` `pal` `nov` `pdf` `foto` `img` `enc` `atu` `jan` |
| Matéria | `materia=` `calc` `fis` `alg` `livre` |
| Configuração inicial | `n=Abertura12&tela=` `ini` `recup` `mat` `pdf` `sobre` `pdfs` `fora` `nenhum` `naoabre` `tut` `outro` `baixa` `falha` `velha` `entra` `codigo` `semnav` `tempo` `chave` `recusa` `api` `ligado` `mudo` `esc` `semx` `perm` `reabre` `pro` `naocria`. Em `falha`, `&erro=` troca entre os nove erros |
| Janela pequena, site | `n=Mini10`, `n=Site10` |
| Marca (aprovada em 2026-12-22) | `n=Caminhos12`, `n=Marca12`, `n=Uso12`, `n=Movimento12`; arquivos em [`marca/`](marca/) |

O protótipo é referência de **aparência e texto**. Não copie o código: o `r12.css` acumula doze rodadas e tem regra que anula regra. Meça no navegador e escreva a folha nova.

## Marca

O símbolo é a integral larga que é a própria curva, com quatro barras da soma embaixo. Os arquivos estão em [`marca/`](marca/):

| Arquivo | Uso |
| --- | --- |
| `icone-escuro.svg`, `icone-claro.svg` | Ícone do app, de 48 px para cima. O escuro é o principal |
| `icone-32.svg` | De 28 a 47 px |
| `icone-16.svg` | Abaixo de 28 px e favicon |
| `simbolo.svg`, `simbolo-escuro.svg` | Símbolo sozinho, para fundo claro e para fundo escuro |

- O ícone não muda com o acento nem com a matéria.
- Onde o protótipo da `Mesa10` ainda mostra o "Pensando…" antigo, vale o de `Movimento12`.

## As regras do desenho

1. **A interface é neutra e a matéria dá a cor.** A cor marca só quatro coisas: aba ativa, Conferir, citação e progresso. No Conferir, ela fica no ícone e só preenche o botão com o mouse, o foco ou a conferência em curso (aprovado em 23/12). Nunca é cor de texto; texto sobre ela é `#161616`.
2. **O único desenho do app é a figura da matéria.** Ela se mexe ao passar o mouse e quando o tutor está pensando, e fica parada no resto do tempo.
3. **Poucas coisas à vista.** O que é raro vai para o menu ⋯ do lugar a que pertence. Só esconda até o mouse passar quando isso liberar espaço, e sempre com caminho pelo teclado.
4. **Um lugar para cada coisa.** ⋯ da folha é do PDF; ⋯ do tutor é da conversa; o clipe é o que entra na mensagem; "Vai junto" é o que o tutor enxerga; + abre arquivos.
5. **STIX é a voz do estudo** (títulos, questões, matemática). O resto é a fonte da interface.
6. Sem sobretítulo, sem subtítulo que só repete o título, sem letras maiúsculas como rótulo.

## Medidas

| Peça | Valor |
| --- | --- |
| Lateral | 232 px; 62 px abaixo de 900 px de janela; linhas de 38 px |
| Barra de abas e cabeçalho do tutor | 46 px |
| Tutor | 432 px; abaixo de 900 px vai para baixo da folha |
| Folha | canto de 12 px, texto de leitura com até 640 px |
| Caixa de mensagem | canto de 22 px; Conferir e Enviar com 36 px de altura |
| Botão de ícone | 32 px, desenho de 17 px, traço de 1,75 |
| Menu | canto de 14 px, linhas de 38 px, 6 px de respiro |
| Texto | 14 px na interface, 15/24 no tutor, 13 px em nota |

## Ordem das fatias

Cada fatia é uma PR com evidência visual e deixa o app inteiro funcionando. Todas entram numa branch de integração, sem tocar na `main` nem na tag 1.5.3 até o Lucas mandar.

| | Fatia | Onde mexe | Testes da área |
| --- | --- | --- | --- |
| 1 | Tokens e fonte | `desk/style.css`, `desk/src/fonts.css`, `desk/src/fonts/` | `contrast`, `css-tokens`, `radius-tokens`, `motion-tokens`, `fonts` |
| 2 | Botão, campo, menu, interruptor, diálogo, aviso | `desk/src/dialogs.css`, `desk/src/motion.css`, `desk/src/notices.css` | `npm run ui -- dialog-standard,color-roles` |
| 3 | Figura e cor da matéria | `desk/config.cjs` (só leitura do campo novo), `desk/src/accent-state.mjs`, `desk/src/accent-picker.mjs` | `config-course-color`, `accent` |
| 4 | Tudo em abas | `desk/src/header-tabs.mjs`, `desk/src/nav.mjs`, `desk/src/view-host.mjs`, `core/tabsview.bend` | `npm run ui -- topbar,layout`, `npm run hunts -- shell,nav` |
| 5 | Lateral, Minimal e 720 px | `desk/src/header.css`, `desk/src/nav-menus.mjs`, `desk/main.cjs` | `npm run ui -- layout,responsive,splitter,topbar` |
| 6 | Controles do PDF | `desk/src/readers.css`, `desk/src/pdf/` | `npm run ui -- pdf,reader` |
| 7 | Tutor e caixa de mensagem | `desk/src/tutor/`, `desk/src/composer/`, `desk/src/chat/`, `desk/src/model-picker.css` | `npm run ui -- chat,composer,send,tutor,timeline` |
| 8 | Conversa à parte, tela cheia e janela pequena | `desk/src/sidechat/`, `desk/src/chat/chat-full.mjs`, `desk/src/mini-mode.mjs` | `npm run ui -- sidechat` |
| 9 | Caderno, com a lei nova | `core/review.bend`, `core/laws/review.bend`, `desk/src/review.mjs` | `npm run verify:bend`, `npm run ui -- review` |
| 10 | Plano, Estatísticas e prova | `desk/src/study/` | `npm run ui -- study-,improvements` |
| 11 | Livros | `desk/src/livros-estante.mjs`, `desk/src/livros/` | os testes `livros*` |
| 12 | Configurações, Efeitos e Guia | `desk/src/settings/`, `desk/src/guide.mjs` | `npm run ui -- settings,about,guide` |
| 13 | Busca única | `desk/src/command-palette.mjs`, `desk/src/study/study-search.mjs`, `core/studysearch.bend` | `npm run ui -- qol` |
| 14 | Configuração inicial (siga `Abertura12`, não `Abertura10`) | `desk/src/setup/`, `desk/src/opencode-providers.mjs`, `core/firstrun.bend` | `npm run ui -- first-run` |
| 15 | Ícone e site | `desk/app-icon-host.cjs`, `site/src/` | `node --test site/test/*.test.mjs`, `node site/test/demo-ui.mjs` |
| 16 | Limpeza do CSS e dos textos que sobraram | `desk/src/*.css`, `desk/src/locales/` | suíte completa, uma vez |

As fatias 1 a 3 são de baixo risco e já mudam a cara do app. A 4 é a mais funda: vale um plano próprio antes de começar. Da 6 em diante, a ordem pode mudar.

Portões que o desenho muda de propósito, e que precisam ser atualizados com a fatia, nunca contornados: `radius-tokens` (só aceita três cantos), `fonts` (exige a Plex), `contrast` (os dois acentos e o trio) e o contraste da cor de cada matéria, que hoje não tem teste.

### Cor livre no `config.json`

Já existe matéria com `color` em hexadecimal (#166). Se a cor for uma das sete, use a do tema. Se for outra, ajuste só a luminosidade em OKLCH até `#161616` passar 5:1 sobre ela e ela passar 3:1 sobre o fundo. Guarde o valor original no arquivo.

## Desempenho

Não medi nada no app; são as escolhas que evitam custo, na ordem em que mais pesam.

- **Figuras paradas por padrão.** Uma se mexe por vez, só com `transform` e `opacity`, e nenhuma com a janela escondida.
- **Desfoque do livro.** `backdrop-filter` sobre a página é refeito a cada rolagem. Desenhe o trecho escondido uma vez num canvas pequeno (1/16) e amplie: fica desfocado sem filtro. O texto continua fora da árvore de acessibilidade até ser revelado.
- **Abas escondidas** ficam em `display: none`. Aba de PDF guarda página, zoom e rolagem, e solta os canvas quando sai de vista. O GeoGebra tem um quadro só, reaproveitado.
- **Conversa longa:** `content-visibility: auto` por mensagem, como o seletor de modelos já faz (`desk/src/model-picker.css`), e atividades interativas só rodam quando estão na tela.
- **Sombra só no que flutua.** Nada que rola tem sombra.
- **Fonte:** uma variável em `woff2` com o alfabeto latino no lugar dos três arquivos da Plex Sans.
- **CSS:** hoje são cerca de 420 kB em `desk/src`. Cada fatia apaga o que substitui; a folha nova não convive com a antiga.

**Efeitos, em Aparência.** *Completos* é o padrão. *Leves* tira animação, sombra e desfoque e mantém cor, figuras e espaços: o app continua bonito, só fica parado. Quem liga "Reduzir movimento" no sistema recebe a parte sem animação sozinho. Um atributo na raiz (`data-effects="light"`) troca os tokens, e nenhuma tela precisa saber disso.

## Acessibilidade

No protótipo, o texto passa 4,5:1 nos dois temas, inclusive no mouse por cima e na seleção; todo botão tem nome; nada corta nem rola de lado entre 720 e 1440 px. O que só dá para conferir no app:

- Ordem do Tab: lateral, abas, folha, tutor. No Minimal, a barra aparece quando recebe foco.
- Abas com `role="tablist"` e setas. Menus com setas, Esc e foco de volta ao botão.
- Fechar uma aba leva o foco para a vizinha.
- O livro nunca expõe ao leitor de tela o trecho que está escondido.
- Contraste forte, texto em quatro tamanhos e zoom da interface continuam, em Leitura e acesso.

## Checklist da fase 2 do porte

O porte em Tauri compara a tela com a 1.5.3. O redesign entra no porte, numa branch própria em cima da `t3/fase-2`, sem merge na `summa-nativo/fase-1`: veja [`PROMPT-IMPLEMENTACAO.md`](PROMPT-IMPLEMENTACAO.md). O arquivo do checklist é local, fora do git; aqui está o destino de cada item visual.

| Item | Destino |
| --- | --- |
| 1. Página do PDF 2 px mais estreita (barra de rolagem) | **Resolve** na fatia 6: barra sobreposta, sem reservar largura |
| 2, 3, L277. Fórmulas e texto alguns px deslocados no Linux | **Corrigir:** é do motor de texto. Refazer a comparação com a fonte nova |
| 4. Barra de rolagem do Linux | **Resolve** nas fatias 5 a 7: todas sobrepostas, sem o espaço reservado |
| 5. Quebra de linha com 21 px no Linux | **Corrigir** na fatia 7: a coluna do tutor muda de largura, então a medida de 356 px deixa de valer |
| L33. Tracejado e barra do topo | **Resolve** nas fatias 4 e 5: os dois saem |
| L58. Barra de título com 43 px | **Resolve** na fatia 5: passa a 46 px, junto das abas |
| L58. Janela com 1116 × 708 no Windows | **Corrigir:** é tamanho de janela, não desenho. Conferir com o mínimo novo |
| L67. Menu nativo | **Fica** o do sistema. Atualizar os itens que mudaram de nome |
| L198. Títulos do PDF gerado, no Linux | **Corrigir:** o redesign não muda o PDF gerado |
| L234. Seleção de texto e tinta | **Resolve** na fatia 6: menu novo de Citar e Anotar |
| L255. Janela de abrir PDF | **Fica** a do sistema |
| L259. Soltar um PDF | **Resolve** na fatia 6: ganha desenho próprio |
| L263. Dois PDFs | **Resolve** na fatia 4: viram duas abas lado a lado |
| L272. Histórico antigo | **Resolve** na fatia 7: sessão antiga só para leitura |
| L349. Resposta chegando, markdown e fórmulas | **Resolve** na fatia 7 |
| L376. Foto pelo celular | **Resolve** na fatia 7: vira diálogo. Página do celular só troca os tokens |
| L499. Chat lateral e passividade | **Resolve** na fatia 8; o aviso vira linha acima da caixa de mensagem |
| Seletor de modelos com 306 × 304 px | **Resolve** na fatia 7: o menu é outro, sem compensar a barra |
| Folha da peça com 159 × 156 px | **Resolve** na fatia 4: vira aba |

O resto daquele arquivo é segurança e gravação de dados, e o redesign não toca.

## Quando uma fatia está pronta

- A tela bate com o protótipo nos dois temas, em 1440 × 900, 900 × 650 e, da fatia 5 em diante, 720 px.
- Nenhum elemento da tela antiga sumiu sem estar em `redesign-comportamento.md`.
- Os testes da área passaram uma vez, e o teste de cada comportamento novo existe.
- O CSS e os textos substituídos foram apagados.
- PT e EN têm as mesmas chaves.
