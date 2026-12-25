# Redesign: o que muda no comportamento

O desenho está no canvas (rodadas 1 a 10) e em [`redesign/`](redesign/README.md). Aqui fica só o que muda **o que o app faz**, para não passar como se fosse troca de visual. Nada disto foi aplicado em `desk/` ainda.

**Decisão:** *aprovado* = o Lucas disse que sim; *autonomia* = decidido por mim na rodada 10, com a autonomia que ele deu; *confirmar* = não aplicar sem a resposta dele.

## Mesa e navegação

| Nº | Hoje | No redesign | Onde mexe | Decisão |
| --- | --- | --- | --- | --- |
| 1 | Matérias só em abas no topo | Dois layouts, Lateral e Minimal, escolhidos nas Configurações; ⌘. alterna. No Minimal, uma chave mostra todas as matérias | cabeçalho, estado de interface, atalho novo | aprovado (R9) |
| 2 | Caderno, Livros, GeoGebra, Plano e Configurações abrem cada um de um jeito (tela, painel, janela) | Todos abrem como aba, ao lado dos PDFs. Um + abre os PDFs da matéria e do computador | navegação inteira; é a mudança mais funda | aprovado (R6, R7) |
| 3 | Menu Estudar junta Caderno, Plano, Estatísticas, Anotações, Backup e Compartilhar | O menu sai. Caderno e Plano ficam na lateral; Estatísticas é uma parte do Plano; Anotações, do Caderno; Compartilhar fica na matéria; Backup, nas Configurações | `desk/src/nav-menus.mjs`, `desk/src/study/` | autonomia |
| 4 | Paleta de comandos, Buscar estudos e busca nos PDFs são três telas | Uma busca só, ⌘K. "Procurar dentro dos PDFs" é a última linha dela | `desk/src/command-palette.mjs`, `desk/src/study/study-search.mjs` | autonomia |
| 5 | Peças do Quadro têm abas próprias dentro do painel | Cada peça é uma aba comum | `desk/src/study/quadro/` | autonomia |
| 6 | Opção "1 ou 2 leitores" | O botão "Lado a lado" põe duas abas juntas. Cada folha mostra o nome do PDF e o nome troca o arquivo daquele lado; só a aba da folha em foco leva a cor (aprovado em 23/12). Nas Configurações, "Abrir os dois lado a lado" diz como a matéria abre | `desk/src/settings/layout-readers-count.mjs` | autonomia |
| 7 | Janela mínima de 900 × 650 | Funciona a 720 px de largura, com o tutor embaixo da folha | `desk/main.cjs` (`minWidth`) | autonomia |
| 8 | O app abre na tela de sempre | Abre na mesma lista e página, com uma linha do tutor sobre onde parou: Continuar ou Sessão nova | `desk/src/resume.mjs` | aprovado (R7) |
| 9 | Soltar um PDF só é percebido depois | Enquanto arrasta, a folha mostra onde ele vai cair | `desk/src/pdf/pdf-drop.mjs` | autonomia |

## Tutor

| Nº | Hoje | No redesign | Onde mexe | Decisão |
| --- | --- | --- | --- | --- |
| 10 | Recolher o tutor (⌘\\) esconde a coluna inteira | Sobra o campo de mensagem com o Conferir, e a conversa abre sozinha quando a resposta chega | `desk/src/main.mjs`, composer | aprovado (R8) |
| 11 | Chat lateral é uma coluna ou janela | "Conversa à parte" é uma aba, com "Levar para a sessão" | `desk/src/sidechat/` | autonomia |
| 12 | Medidor de contexto fica à vista | Fica dentro de "Vai junto", com o Resumir. Só aparece fora dali quando estiver perto do limite | `desk/src/context-meter.mjs` | autonomia |
| 13 | Calculadora é uma barra no rodapé | Abre por cima do campo de mensagem e some ao fechar | `desk/src/calc-float.mjs` | autonomia |
| 14 | Escolher outra janela para o Conferir fica num seletor próprio | Fica no menu do clipe | `desk/src/conferir.mjs` | autonomia |
| 15 | Dá para fixar ações na caixa de mensagem | Sai: o clipe já junta todas | `desk/src/composer/composer-pins.mjs` | aprovado em 2026-12-22 (tira uma função) |
| 16 | No modo Livre, a tela abre com leitores vazios | Sem nada aberto, o tutor ocupa a tela | `desk/src/study/free-study-chrome.mjs` | autonomia |

## Estudo

| Nº | Hoje | No redesign | Onde mexe | Decisão |
| --- | --- | --- | --- | --- |
| 17 | A revisão mostra a questão junto com "O que você tentou" e "Onde travou" | Aparece só a questão. A tentativa abre em "Comparar com o que tentei", e só então vem "Como foi?" | `core/review.bend`. **Pede lei:** a tentativa não aparece antes de o aluno pedir | aprovado (R8) |
| 18 | As ações de cada tarefa do Plano ficam sempre à vista | Aparecem ao passar o mouse ou pelo teclado | `desk/src/study/study-plan-view.mjs` | aprovado (R9) |
| 19 | Na rodada sem dicas, o relógio e a entrega dividem espaço com o chat | A coluna do tutor vira a prova: relógio, páginas e Entregar; depois, a nota por questão | `desk/src/study/no-hints-round.mjs`. As leis de `core/laws/rodadasemdicas.bend` não mudam | autonomia |
| 20 | No livro, Revelar, Perguntar aqui e Guardar trecho ficam numa barra no pé | Ficam na página: Revelar sobre o próximo trecho, os outros dois embaixo do trecho atual | `desk/src/livros/leitor.mjs`. As leis de `core/laws/livros.bend` não mudam | aprovado (R9) |
| 21 | O zoom do livro fica no topo; "Leitura ativa" também | Os dois vão para "Mais opções do livro" | `desk/src/livros/leitor.mjs` | aprovado (R9) |

## Configurações, matéria e abertura

| Nº | Hoje | No redesign | Onde mexe | Decisão |
| --- | --- | --- | --- | --- |
| 22 | Configurações é um diálogo com Salvar e Cancelar | É uma aba, e cada opção vale na hora. Campo de pasta ou programa só vale depois de conferido; se falhar, fica o valor antigo e o erro aparece embaixo | `desk/src/settings/` | autonomia |
| 23 | Seções atuais das Configurações | Nove: Aparência, Matérias, Tutor, PDFs, Escrita à mão, Leitura e acesso, Atalhos, Dados e backup, Sobre | `desk/src/settings/settings-chrome.mjs` | autonomia |
| 24 | Cor de acento: Grafite ou Violeta | Cor da matéria ou Grafite. Quem usa Violeta passa para a cor da matéria | `desk/src/accent-state.mjs`, migração do valor salvo | aprovado (R8) |
| 25 | A matéria pode ter `color` no `config.json` (#166) e só o ícone do caderno a usa | A cor passa a marcar aba ativa, Conferir, citação e progresso. Entra uma figura (`figure`), sugerida pelo nome e trocável em Matérias | `desk/config.cjs` **só na leitura do campo novo, sem tocar nos defaults** | autonomia |
| 26 | Não há escolha de desempenho | "Efeitos": Completos ou Leves (sem animação, sombra e desfoque) | `desk/src/settings/display-preferences.mjs` | autonomia |
| 27 | A primeira abertura tem sete passos | Cinco: matéria, PDFs, tutor, escrita e pronto. Ferramentas e tour saem; o Guia cobre os dois. Ver "Configuração inicial", abaixo | `desk/src/setup/` e `core/firstrun.bend` | autonomia |
| 28 | Aviso de atualização é um balão | É uma linha na lateral, acima de Configurações, que abre o diálogo | `desk/src/about-update.mjs` | autonomia |
| 29 | O Guia é uma tela cheia | É uma aba | `desk/src/guide.mjs` | autonomia |
| 30 | O mascote ∫ Σ ∇ aparece na busca vazia do Guia e na página do celular | Sai do Guia; a busca vazia fica só com a frase | `desk/src/guide.mjs`, `desk/phone-cast.cjs` | aprovado em 2026-12-22 (tira um desenho) |

## Existe hoje e não tem quadro próprio

Nenhum destes pode sumir. A coluna da direita é a regra para quem for implementar.

| Elemento | Onde fica |
| --- | --- |
| @ e / na caixa de mensagem | Continuam, com o desenho dos menus e as mesmas teclas |
| Aviso de passividade, limite grátis, sem internet durante a resposta | Uma linha acima da caixa de mensagem, como a de retomada |
| Nota sugerida pelo tutor e proposta de revisão | Cartão na conversa, igual ao do PDF criado |
| Livro: páginas sem texto, confirmação das seções, ajustes dos blocos | Aviso e lista na folha do livro, com o desenho dos estados vazios |
| Plano: ligar a tarefa ao PDF aberto, trocar, desligar | No menu ⋯ da tarefa |
| Conectar provedores do OpenCode | Dentro de Configurações, Tutor, no mesmo cartão da conta |
| Relatório de problema e triagem | Configurações, Sobre |
| Ambitus | Aba comum |
| Página do celular | Mesmos tokens; desenho atual |

## Dependência nova

- A fonte Wix Madefor Text (licença OFL) vem dentro do app, no lugar da IBM Plex Sans. **Aprovada em 2026-12-22.**

## Configuração inicial (rodada 12)

Desenho em `redesign/prototipo/Abertura12.dc.html`. Ele troca o `Abertura10`, que tinha dois erros: deixava pular a pasta dos PDFs (o núcleo exige nome e pasta em `canCreate`) e prometia modelos grátis "sem cartão" (o app avisa que o site pode pedir).

| Hoje | No desenho novo | Decisão |
| --- | --- | --- |
| Instala o OpenCode, chama o tutor e só depois mostra as contas | A pessoa escolhe a conta primeiro; a instalação começa por causa da escolha e segue para o login daquela conta | aprovado em 2026-12-22 |
| O programa do Conferir é um detalhe no Pronto | Vira o passo "Onde você escreve?", com Xournal++, outro programa ou papel | aprovado em 2026-12-22 |
| A permissão de Gravação de Tela só aparece como erro no primeiro Conferir | É pedida nesse passo, com a explicação. Pode ficar para depois | aprovado em 2026-12-22 |
| Fechar no meio recomeça a primeira abertura | Precisa guardar o passo e as escolhas, porque o macOS só libera a captura depois de reabrir o app | aprovado em 2026-12-22 |
| Tema e acento em Boas-vindas; som, avisos, atalho global e tamanho do texto no Pronto | Saem daqui. O tema segue o sistema e tudo continua nas Configurações | autonomia |
| Sete passos com cena ilustrada | O símbolo da marca, grande: as barras refinam a cada passo e viram a barra de progresso da instalação | aprovado, junto com a marca |

Não muda: a matéria só nasce em "Criar a matéria"; "Estudar sem matéria" continua como saída; soltar arquivo vale na janela inteira; a pasta de notas aparece no resumo e o cofre do Obsidian é só uma oferta; em `empty` a tela começa na matéria e não mostra a linha Notas. Os nove erros da instalação mantêm os textos de hoje.
