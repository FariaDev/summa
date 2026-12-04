# Decisões do Lucas: rodada carbon-r3, tela principal

O pedido veio do `summa-redesenho/PROMPT.md` (repositório Experimentos):
redesenhar a Summa começando pela tela principal (matéria aberta, dois PDFs e o
tutor), com duas ou três direções diferentes, e só mexer em `desk/` depois da
aprovação. Nada em `desk/` mudou.

Cada item traz as opções, a minha recomendação e a captura que mostra a
diferença. Quem decide é você.

## Como abrir

Abra `index.html` no navegador. Cada direção tem a barra **Protótipo** no
canto de baixo, que troca tema, acento, sistema (macOS, Windows, Linux),
idioma (PT, EN), estado e movimento reduzido. As outras páginas:

- `comparar.html`: a tela de hoje (captura do app) ao lado de uma direção, em
  1440 ou 1024 px.
- `estados.html`: os sete estados de uma direção lado a lado.
- `lado-a-lado.html`: a Summa em meia tela de um monitor de 1920 ou 1440 px,
  com o Xournal++ na outra metade.
- `capturas/`: as mesmas telas em PNG, para ler sem abrir o navegador.

As fórmulas do protótipo são MathML, para a página abrir sem servidor. No app
continuam no KaTeX. As páginas de PDF são HTML imitando o pdf.js, com
material inventado.

## As três direções

| | A. Mesa afinada | B. Margem | C. Foco |
| --- | --- | --- | --- |
| Ideia | A identidade de hoje, com a tela reorganizada | A Summa como papel: tons quentes e o tutor escrito em STIX | Desenhada a partir da meia tela ao lado do Xournal++ |
| Matérias | Abas no topo | Lateral que recolhe para trilho | Seletor no topo |
| Abas da mesa | Ícones à direita do topo | Na lateral, abaixo das matérias | Grupo segmentado com "Mesa" |
| Leitores | Sempre lado a lado | Sempre lado a lado | Abas ou lado a lado, conforme a largura |
| Controles da página | No cabeçalho do leitor | No cabeçalho do leitor | Pílula flutuante no pé do leitor |
| Tipo | Plex e STIX | Plex nos controles, STIX 17px no tutor | Fonte do sistema |
| Cor | Cinzas neutros, grafite e violeta | Papel quente, tinta, grafite e terracota | Ardósia, índigo e grafite |
| Calculadora | Barra própria | Barra própria | Dentro do composer |
| Captura | `capturas/a-1440-claro.png` | `capturas/b-1440-claro.png` | `capturas/c-1440-claro.png` |

### O que as três têm em comum

Algumas mudanças valem em qualquer direção, porque corrigem problemas da tela
de hoje:

- **"Vai junto" desce para dentro do composer.** O `CONTEXT.md` define essa
  linha como "a linha acima da caixa de mensagem", mas hoje ela fica sob o
  título da sessão (`Apostila.pdf, p. 1 +1`), longe do botão de enviar. Em
  todas as direções, os materiais, a página e a questão ativa aparecem como
  peças logo acima do campo, com "Editar" na ponta.
- **Conferir ganha nome.** Hoje é um ícone sem rótulo no pé do composer. É a
  ação que liga os dois apps, então aparece escrita.
- **O cabeçalho do leitor junta rótulo e arquivo num botão só**, e a página
  vira um campo em que se digita o número.
- **Livre fica junto das matérias**, como primeira entrada, porque é um lugar de
  estudo e não uma ferramenta. Caderno, GeoGebra, Livros e Plano ficam num
  grupo à parte.
- **Estados desenhados:** vazio (matéria sem PDFs e sessão nova), carregando (a
  página em esqueleto e o "Pensando…" com a integral), erro (PDF que sumiu e
  OpenCode que caiu, com "Tentar de novo" que devolve a pergunta ao campo,
  como na D4 do ciclo 2), tutor desligado, resposta longa com fórmulas e
  conversa com dezenas de mensagens (com "Resumir agora").
- **Nenhuma tela mostra resposta antes da tentativa.** A resposta longa explica
  a regra do produto com outro exemplo e devolve o exercício 2 para o aluno.

## D1. Qual direção segue

- **A.** Mesa afinada: menor risco, quase tudo cabe nos testes de janela de
  hoje.
- **B.** Margem: a mais diferente no visual, com o mesmo arranjo de colunas.
- **C.** Foco: a mais diferente no arranjo, e a única pensada para a meia tela.
- **C com a pele da A.** O arranjo da C (seletor de matéria, abas da mesa
  agrupadas, leitores em abas ou lado a lado), com o tipo e as cores da A.

Recomendo **C com a pele da A**. O uso real da Summa é dividir a tela com o
Xournal++, e a C é a única que trata isso como caso principal
(`capturas/c-lado-a-lado-1920.png`). A pele da A mantém o que já foi aprovado
e testado (Plex, STIX, cinzas neutros, grafite e violeta), e a fonte do sistema
da C deixaria as capturas diferentes em cada sistema. A B fica como opção de
visual (ver Personalização).

Ganha: a meia tela deixa de ser um caso espremido. Perde: o topo deixa de
mostrar todas as matérias de uma vez; troca-se com um clique a mais ou
com ⌘1 a ⌘9.

## D2. Onde ficam as matérias

- **A.** Abas no topo, como hoje.
- **B.** Lateral com nome, que recolhe para um trilho com monogramas (C₁, F₁, ÁL).
- **C.** Seletor no topo, com a matéria aberta escrita.

Recomendo **C**. Em 1024 px a aba de hoje já corta o nome ("Cál…", em
`capturas-atuais/03-principal-1024-escuro.png`), e cada matéria nova tira
espaço das abas da mesa. O seletor cabe em qualquer largura e o nome nunca
some. A lateral da B é a mais clara com muitas matérias, mas custa 224 px
(60 px recolhida) de uma tela que já divide espaço com o Xournal++.

## D3. Os dois leitores

- **A.** Sempre lado a lado. Abaixo de 980 px, o segundo some.
- **C.** Um painel só: abas quando falta largura, lado a lado a partir de
  1280 px, com os dois botões no canto para escolher. A escolha fica salva
  por matéria.

Recomendo **C**. Na meia tela de um monitor de 1920 px, dois leitores e o tutor
dão uns 300 px por PDF, o que não se lê. Com abas, o enunciado e o formulário
continuam a um clique, e a página fica com a largura toda.

## D4. Controles da página

- **A.** No cabeçalho do leitor (número da página, buscar, mais opções).
- **C.** Numa pílula flutuante no pé do leitor, com zoom.

Recomendo **A**, mesmo seguindo a C no resto. A pílula libera o cabeçalho, mas
cobre o pé da página, que é onde costumam ficar a última linha da questão e a
fórmula de rodapé. No cabeçalho os controles nunca tampam nada.

## D5. Conferir e Enviar

- **A.** Conferir com nome, botão secundário; Enviar segue cheio no acento.
- **C.** Conferir cheio no acento; Enviar vira secundário.

Recomendo **C**. Quem escreve manda com Enter e quase não clica em Enviar,
enquanto Conferir só existe como clique e é o gesto que o método pede
("resolva à mão e confira"). O acento vai para o que a pessoa mais clica.

## D6. Tipografia

- **A.** IBM Plex Sans na interface, STIX Two nos títulos e na matemática
  (como hoje).
- **B.** O mesmo, com o texto do tutor em STIX 17/27.
- **C.** Fonte do sistema (SF, Segoe UI Variable, Cantarell ou Noto).

Recomendo **A**. É a identidade aprovada e é igual nos três sistemas, o que
mantém as capturas dos testes estáveis. O tutor em STIX da B é mais agradável
em resposta longa, mas cada linha fica uns 12% mais alta, então entra só no
visual Margem.

## D7. Paleta e acentos

- **A.** Cinzas neutros, grafite (padrão) e violeta.
- **B.** Papel quente: fundo `#f6f3ec`, palco `#e9e4d9`; acentos tinta
  `#2d4a8a` (padrão), grafite e terracota.
- **C.** Ardósia: cinzas frios, índigo `#4740c8` (padrão) e grafite.

Recomendo **A**, com uma correção: o violeta escuro do botão (`#8957d0`) dá
4,84:1 com o texto branco, abaixo dos 5:1 que o prompt pede. Nesta rodada ele
passa a `#8352c9` (5,23:1), com a mesma cara. O teste do app
(`desk/tests/contrast.test.mjs`) pede 4,5:1 no texto sobre o acento, não 5:1:
por isso o `#8957d0` passa lá. Se o alvo é 5:1, o teste precisa subir junto.

A paleta quente da B é bonita, mas o branco da página do PDF destoa do cromo
amarelado, que é o motivo dos cinzas neutros no `DECISOES.md`. Por isso ela
fica como opção.

Todas as combinações das três direções passam: texto a 4,5:1, botão cheio a
5:1 e borda de controle a 3:1, nos dois temas.

## D8. Calculadora

- **A.** Barra própria no pé da coluna do tutor (como hoje).
- **C.** Linha dentro do composer.

Recomendo **A**. Dentro do composer ela some quando o tutor está desligado
(`capturas/c-estado-desligado.png`), e a calculadora não depende do tutor.

## D9. Mensagem do aluno

- **A.** Balão cinza à direita.
- **B.** Texto sem balão, com um fio no acento à esquerda, como nota de margem.
- **C.** Balão tingido pelo acento.

Recomendo **A**. A B só funciona com o tutor em serifa ao lado; sem a serifa, o
fio sozinho distingue pouco quem fala. Fica no visual Margem.

## D10. Barra de título em cada sistema

Igual nas três: no macOS os semáforos entram na barra do topo (na B, no topo
da lateral); no Windows os botões da janela ocupam o canto direito
(`titleBarOverlay`), e a barra reserva 138 px; no Linux fica a moldura do
sistema. Os atalhos aparecem como ⌘K no macOS e Ctrl+K nos outros. Troque o
sistema na barra Protótipo para ver.

## Personalização: o que vira opção

Prefiro poucos conjuntos coerentes. Proposta para Aparência:

| Opção | Valores | Por quê |
| --- | --- | --- |
| Visual | **Summa** (padrão: a pele da A) · **Margem** (papel quente, tutor em STIX, mensagem com fio) | Um conjunto só, com contraste validado, em vez de três chaves soltas (paleta, fonte do tutor, estilo do balão) |
| Tema | Claro · Escuro · Sistema | Já existe |
| Acento | Os do visual escolhido: grafite e violeta no Summa; tinta, grafite e terracota no Margem | Cada visual tem os acentos que passam no contraste dele |
| Leitores | Automático · Um · Lado a lado | O "Automático" segue a largura; a escolha manual fica salva por matéria |
| Tutor | À direita · À esquerda | Depende de que lado da tela fica o Xournal++ |
| Densidade, tamanho do texto do chat, tamanho das fórmulas, página escura do PDF | Como hoje | Já existem e não brigam com nada |

Deixo de fora:

- **Fonte livre e cor livre (hex).** Cada combinação teria de passar no
  contraste e nas capturas; o visual Margem cobre quem quer outra cara.
- **Calculadora dentro ou fora do composer.** Um lugar só (D8).
- **Controles da página no cabeçalho ou na pílula.** Um lugar só (D4).
- **Largura da coluna do tutor em número.** A divisória já arrasta, e a largura
  fica salva.

## O que vem depois

1. Você escolhe a direção (D1) e as decisões que discordar.
2. Eu refaço só a tela principal na direção escolhida, já com os ajustes.
3. Com ela aprovada, a ida para `desk/` é em fatias pequenas, com os testes de
   janela passando. Eles dependem dos ids dos elementos, então cada fatia
   mantém os ids de hoje ou atualiza o teste junto.
4. Depois, na ordem do prompt: Ajustes, primeira abertura, abas (Caderno,
   Livros, GeoGebra, Livre, Plano) e o site.
