# Prompt: revisão dos textos da Summa

Para colar no Gemini 4 Neon quando a versão final estiver aprovada. Se o app já tiver ido para outra branch, troque a primeira linha de **Onde trabalhar**.

---

Você vai revisar todos os textos da Summa: o app, o site e o que a marca diz de si. A Summa é um app de estudo gratuito e de código aberto. A pessoa abre a lista e a apostila em PDF lado a lado, resolve à mão no Xournal++ ou no papel, e um tutor de IA confere a conta, dá dica e aponta a página certa. Se a pessoa pedir a resposta, ele dá; só segura no simulado, no quiz e nos exercícios de livro. Quem usa é estudante, quase sempre de exatas, estudando sozinho e concentrado.

Boa parte destes textos foi escrita por modelos de IA, e isso aparece. O app, o site e o README existem em português e em inglês, e o inglês veio de tradução. Seu trabalho tem três objetivos, nesta ordem:

1. **Cortar o que não precisa existir.** É o mais importante. Modelo de IA põe texto demais: explica o botão que já se explica, repete o título na frase de baixo, avisa o óbvio, fecha com um resumo.
2. **Tirar o tom de IA do que sobrar**, para parecer escrito por uma pessoa que usa o app e respeita o tempo de quem lê.
3. **Revisar o inglês como texto próprio**, não como cópia do português. As regras estão em **O inglês**, mais abaixo.

## Onde trabalhar

- App: repositório `FariaDev/Experimentos`, branch `claude/versao-final`, pasta `summa-nativo/tauri`
- README, site e documentos: repositório `FariaDev/summa`, branch local `claude/summa-visual-redesign-629b5e` (a `main` ainda tem o site antigo)

Crie uma branch nova a partir dessas. Não faça push, não abra PR e não mexa em `main`.

## O que revisar, em ordem

1. **Textos do app**, em `casca-real/src/locales/pt-BR.json` e `en.json`. São cerca de 3.500 chaves em cada idioma, em botões, menus, avisos, erros, telas vazias, guia e primeira abertura.
2. **README** (`README.md` e `README.en.md`).
3. **Site e marca.** É a primeira coisa que alguém lê, então merece mais cuidado que o resto, e tem regras próprias em **Site e marca**, mais abaixo.
   - Site novo: todos os textos estão em `site/src/strings/pt.json` e `en.json`, inclusive o título da aba, os exemplos da demonstração (`demo.*`) e as frases que o script usa (`js.*`). As chaves têm de ser as mesmas nos dois arquivos, na mesma ordem. Para ver no lugar: `node site/build.mjs --offline` e `npx serve site/dist` (o inglês fica em `/en/`). No fim, rode `node --test site/test/*.test.mjs`. Se o título principal mudar, avise: a imagem de compartilhamento precisa ser refeita.
   - Marca: a descrição curta do repositório no GitHub, a do pacote e a do instalador, o texto das notas de versão, a primeira abertura do app e a frase do rodapé sobre o ∫.
4. **Documentos para quem usa:** `desk/SETUP.md`, `docs/manual/`, `visual-check/README.md`, e a versão em inglês de cada um, quando existir.
5. **Documentos para quem desenvolve:** `desk/README.md`, `CONTEXT.md` e os README do porte. Aqui, só corte repetição e frase vazia. Precisão técnica vale mais que fluidez.

## Teste para cada texto

Pergunte: **o que a pessoa perderia se isto sumisse?** Se a resposta for "nada", apague. Na dúvida entre encurtar e apagar, proponha apagar e explique em uma linha.

Um texto merece ficar quando evita um erro, diz o que vai acontecer com os dados da pessoa, explica algo que a tela não mostra ou diz como sair de um problema.

## Sinais de texto de IA para caçar

- Travessão no meio da frase (há umas 57 frases assim só na interface). Troque por ponto, vírgula ou dois pontos, ou corte a segunda metade.
- "Não é só X, é Y", "mais do que X", e frases que negam algo que ninguém disse.
- Listas de três por costume: "rápido, simples e poderoso".
- Adjetivo de propaganda: poderoso, completo, intuitivo, perfeito, robusto, sem esforço, de forma simples.
- Verbos inchados: "permite que você visualize" em vez de "mostra"; "realizar a captura" em vez de "capturar".
- Frase de abertura que só anuncia o que vem, e frase final que só repete o que foi dito.
- Subtítulo que explica o título. Rótulo pequeno acima do título.
- Todas as frases com o mesmo tamanho e o mesmo ritmo.
- Negrito demais, emoji, exclamação, entusiasmo.
- Texto que pede desculpas, tranquiliza ou elogia a pessoa.

Cuidado com o exagero contrário: não ponha gíria, piada nem erro de propósito para "parecer humano". O tom certo é o de um colega que sabe do assunto e fala pouco.

## Site e marca

Aqui o risco é outro: não é texto demais, é texto que serviria para qualquer app. A pergunta para cada frase é: **dá para trocar "Summa" pelo nome de outro app de estudo e a frase continuar de pé?** Se der, ela é genérica. Troque por algo que só a Summa faz, ou apague.

- **Mostre a coisa, não a qualidade dela.** "O tutor lê a conta que você fez no Xournal++" diz algo. "Aprenda de um jeito mais inteligente" não diz nada.
- **Título diz o que a pessoa faz ou recebe.** Nada de frase de efeito, trocadilho, pergunta retórica, verbo no imperativo motivacional ("Domine", "Transforme", "Potencialize", "Desbloqueie", "Eleve") nem par de frases curtas com ponto ("Menos teoria. Mais prática.").
- **Sem vergonha alheia.** Nada de tentar soar jovem, íntimo ou engraçado; nem "sua jornada de estudos", "seu novo parceiro", "diga adeus a", "feito com carinho", "estudar nunca foi tão fácil".
- **Sem prova inventada.** Nenhum número de usuários, depoimento, nota, selo ou "o melhor". Também não compare com outro app pelo nome.
- **IA é detalhe, não argumento.** Diga o que o tutor faz. "Com o poder da IA" sai.
- **Seja franco sobre o limite.** Se precisa de internet, de chave ou de clicar em "Abrir Mesmo Assim", o site diz com todas as letras.
- **O tutor não é um fiscal.** Não escreva que ele "não dá a resposta" nem que ele "te obriga a pensar". Ele ajuda do jeito que a pessoa pedir.
- **A matemática dos exemplos faz parte do texto.** Confira cada conta, unidade e data. Uma conta errada no site de um app de estudo é pior que qualquer clichê. O erro de sinal no exemplo do topo é de propósito.
- **Cuidado com o clichê novo**, que parece texto bom: título em dois pedaços ("Doze salas. Três jeitos."), faixa de números grandes, detalhe inventado para dar cor, piada seca no fim de cada parágrafo, frase de despedida no rodapé, e palavra de virtude sobre si mesmo ("simples", "honesto", "cuidadoso").
- **Cortar um vício não pode criar outro.** Sem travessão, não vire tudo frase de três palavras. Sem "não é X, é Y", não troque por "em vez de" em toda linha. Sem listas de três, não faça tudo em pares.
- **Leia o site inteiro em voz alta, de uma vez.** Procure ideia repetida em duas seções, títulos com o mesmo molde e frases com o mesmo ritmo.

Para o título principal, a frase de descrição do GitHub e os títulos de cada seção, traga **três opções** com uma linha dizendo o que cada uma ganha e perde, e diga qual você escolheria. "Manter como está" pode ser uma delas. Quem decide é o Lucas.

A história do ∫ e do nome (o S alongado de *summa*, Leibniz em 1675, *Solvitur ambulando*) é verdadeira e é da marca. Pode ser mais curta, mas não mais épica.

## Como escrever

- Português do Brasil, frases curtas, palavras comuns. Trate por "você", mas só quando precisar.
- Botão é verbo e diz o que acontece: "Guardar", "Restaurar backup". Só a primeira letra maiúscula, sem ponto final.
- O nome da ação não muda no caminho: se o botão diz "Exportar", o aviso diz "Exportado".
- Erro diz o que houve e o que fazer agora. Sem culpa, sem desculpa e sem jargão ("ponte", "turno", "applet", "servidor MCP").
- Tela vazia diz o que fazer para enchê-la, em uma frase.
- O inglês segue as mesmas regras, mais as da parte **O inglês**.

### Palavras do app

Use sempre a mesma palavra para a mesma coisa:

| Use | Não use |
| --- | --- |
| matéria | curso, disciplina |
| sessão (a conversa principal guardada) | conversa, chat |
| conversa à parte (a conversa separada); "À parte" só na aba | chat lateral, sidechat |
| tutor | IA, assistente, agente, motor |
| Conferir (o botão que manda a página ao tutor) | verificar, checar |
| Caderno, Plano, Livros, Livre, Guia (nomes próprios, com maiúscula) | variações |
| captura | print, screenshot |
| apagar (dado que some), tirar (sai da lista, mas continua existindo) | excluir, deletar, remover |
| Summa | Mesa, Mesa de Estudos |

Se achar um termo melhor que o da tabela, não troque por conta própria: proponha.

## O inglês

Leia primeiro o inglês sozinho, sem olhar o português, como alguém que só fala inglês e abriu o app hoje. Marque o que soa estranho. Só depois compare os dois, chave por chave.

**Procure ao ler sozinho:**

- **Português por baixo do inglês:** ordem das palavras, artigo sobrando ("the Physics"), "of" em cadeia ("the page of your material" → "the page in your notes"), "make" e "do" trocados, "open the doubt", "in the hour of".
- **Falsos amigos do estudo:** prova é *exam* ou *test*, não *proof*; lista é *problem set*; apostila é *course notes*; formulário é *formula sheet*, não *form*; gabarito é *answer key*; matéria é *subject* ou *course*, não *matter*; simulado é *practice exam*; enunciado é *problem statement*; dúvida é *question*, não *doubt*.
- **Cara de texto de IA em inglês:** seamless, effortless, powerful, unlock, elevate, empower, dive into, delve, supercharge, "your study journey", "not just X, but Y", "whether you're X or Y", travessão no meio da frase, e todo título em Capitalização De Título.
- **Botão que não parece botão:** verbo primeiro, só a primeira letra maiúscula, sem ponto final. *Check*, *Save*, *Restore backup*.

**Procure ao comparar:**

- **Sentido trocado, perdido ou inventado.** O inglês não promete mais nem menos que o português. Confira com mais cuidado erros, avisos de apagar, privacidade e o que sai do computador.
- **Frase que ficou só em um idioma**, ou que ficou em português dentro do inglês.
- **Nomes sempre iguais.** A mesma coisa tem um nome só no app, no site e no README, e o texto cita o botão exatamente como ele aparece na tela. Monte a tabela dos nomes em inglês (Conferir, Caderno, Plano, Livros, Livre, Guia, sessão, conversa à parte, matéria) a partir do que o app usa hoje e mostre junto com a amostra. Se um nome for ruim, proponha outro, mas não troque sozinho.
- **Plural, número e data.** "1 page" e "2 pages"; vírgula decimal vira ponto; dia e mês por extenso, porque 03/04 é lido de dois jeitos.
- **Matemática.** Em inglês, sen vira *sin* e tg vira *tan*, também nas figuras, na conta à mão, no gráfico e na explicação.
- **Tamanho.** Texto que cresceu não pode cortar botão, aba nem título. Olhe as telas em inglês, também em janela estreita e no celular.

Use inglês americano, simples, que também sirva a quem tem o inglês como segunda língua: sem gíria e sem expressão idiomática. Se a frase em inglês ficou melhor que a em português, avise, porque talvez o português deva mudar.

No site, o título principal e os títulos de seção em inglês são escritos de novo a partir da ideia, não traduzidos palavra por palavra.

## O que não mudar

- **Nomes das chaves** do JSON e tudo entre chaves, como `{name}` e `{count}`, e as marcas HTML (`<kbd>`, `<strong>`). Cada `{variável}` do original continua existindo.
- **Textos que o tutor lê, não a pessoa.** São instruções para o modelo, e mudar uma palavra muda o comportamento dele. Não toque em chaves que contenham `prompt`, `instruction` ou `roteiro`, nem nas que começam com `studyctx.`, `sidechatctx.`, `chatpdf.`, `livros.mcp.`, `handoff.` e `export.`. Também não toque em nenhum texto que fale "o aluno" ou cite uma ferramenta, como `criar_atividade`; muitos deles estão em `err.pdf.*`, `err.note.*` e `err.notebook.*`.
- **Palavras de busca** (`*.search`): não aparecem na tela, só ajudam a busca a achar.
- **Créditos, licenças e direitos autorais.**
- **Afirmações sobre privacidade, dados e o que sai do computador.** Pode simplificar a frase, nunca o compromisso. Não invente promessa nem recurso.
- **`CHANGELOG.md`, `docs/adr/`, `AGENTS.md` e `docs/agents/`.**
- **Comandos, caminhos, nomes de arquivo e números de versão.**
- Código. Se um texto errado estiver fora dos arquivos de idioma, anote em vez de mudar.

## Como trabalhar

1. **Leia antes de mexer.** Veja as capturas de tela indicadas ou abra o app isolado com material inventado, porque texto só se julga no lugar em que aparece. Nunca use os dados reais da pessoa.
2. **Mostre uma amostra antes do resto.** Pegue umas 40 frases variadas, numa tabela: português e inglês, antes e depois, e o motivo em poucas palavras. Umas 10 devem ser do site e da marca, e em umas 15 o problema deve ser do inglês. Marque as que você apagaria. **Pare e espere o Lucas aprovar o tom.**
3. Aprovado, siga por áreas (abertura, tutor, PDFs, Caderno, Configurações, erros, guia, README, site), com um commit para cada uma.
4. Texto apagado da tela não é só string vazia: a chave e o elemento vazio também saem. Isso é código, então liste esses casos para o Claude fazer.
5. Mude português e inglês juntos. No fim de cada área, releia o inglês inteiro dela de uma vez, sem o português ao lado.
6. No fim, na pasta do app, rode uma vez: `node scripts/gerar-shim-casca.mjs`, `npm run check`, `npm run verify:fidelidade` e `npm test`. Alguns testes comparam frases. Se um deles falhar só por causa do texto novo, liste a falha com o antes e o depois; não enfraqueça o teste.

## Entrega

- Quantas frases saíram, quantas mudaram e quantas palavras a interface perdeu.
- As 20 mudanças que mais fazem diferença, com antes e depois.
- As opções de título e de descrição do site e da marca, nos dois idiomas, para o Lucas escolher.
- Os erros de tradução que mudavam o sentido, um por linha, e a tabela final dos nomes em inglês.
- O que você apagaria, mas precisa de decisão.
- Trechos em que o texto promete algo que o app não parece fazer.

Se um texto já está bom, deixe como está e siga. Mudar por mudar também é defeito.
