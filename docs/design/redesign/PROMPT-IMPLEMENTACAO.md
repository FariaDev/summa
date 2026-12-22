# Prompt para a sessão que vai implementar

Você vai levar o redesign da Summa, meu app de estudos, para o porte em Tauri. O design está pronto e aprovado: **não desenhe de novo nem proponha outra direção.** Responda em português simples.

## Fontes, da mais forte para a mais fraca

1. O que eu disser na conversa.
2. `summa-redesenho/redesign/`: `README.md` (regras, medidas, fatias), `redesign-comportamento.md` (o que muda no que o app faz), `para-revisar.md`, `tokens.css`, `marca/` e `prototipo/`.
3. O design system "Summa": https://claude.ai/artifact/MwS9eBZaUDAy4Qx1wgatwb. Leia com as ferramentas de artefato (`list_files`, depois `read_file`). Vale para toda tela sem quadro próprio.
4. O canvas: https://claude.ai/artifact/Kdo1D4kajhgZ8NzQkxqCHx. As páginas que valem são a 10 e as duas da 12. As outras são histórico.

`summa-redesenho/PROMPT.md` é o pedido antigo. Dele só valem as regras de produto, em "O que fica". O protótipo e as peças em React são referência de aparência: o app é HTML, CSS e JavaScript sem framework, e nada de React entra nele.

## Onde trabalhar

- Repositório `~/Developer/Experimentos`, **público**. Só material inventado, nunca minhas matérias, PDFs ou conversas.
- A branch de integração é a da sua worktree, que parte de `t3/fase-2`. Subagente que escreve código usa worktree e branch próprias, tiradas dela. Não mexa nas branches e worktrees que já existem. Nada entra na `summa-nativo/fase-1` nem na `main` sem meu OK.
- `~/Developer/summa` é só leitura. Os caminhos `desk/src/…` do guia correspondem a `summa-nativo/tauri/casca-real/src/…`; o que era `desk/*.cjs` virou shim ou Rust.
- Antes de começar, leia o `AGENTS.md` da branch e, em `summa-nativo/fase-1/ESTADO.md`, só as regras do topo e a última seção.
- Commits sem `Co-Authored-By`. Push só quando eu pedir.

## Fatia 0: preparar o terreno

Nada visual. É a única coisa a fazer antes de me mostrar o plano.

1. **Fidelidade.** `verify:fidelidade` exige que `casca-real/src/` seja igual à 1.5.3. O visual novo vai morar ali mesmo, não numa folha por cima. Troque a checagem por: todo arquivo continua igual à 1.5.3, **menos** os de uma lista de liberados, e cada fatia acrescenta só os que mexeu. Assim ela ainda pega mudança sem querer.
2. **AGENTS.md da branch.** Hoje ele manda manter paridade e não melhorar a tela. Diga que nesta branch vale o redesign, com funções e dados salvos preservados.
3. **Leis em Bend.** O porte tem as fontes e as provas em `scripts/provas-bend/`, mas não recompila: consome `src/generated/`. Abas, Caderno, busca e configuração inicial mudam leis. Descubra como regenerar com a toolchain pinada e deixe um comando para isso, com checagem de que gerado e fonte batem.
4. **Medidas de imitação.** `line-height-normal-gerado.mjs`, `mensagens-largura-shim.mjs` e parecidos existem para copiar a 1.5.3. Liste cada um e a fatia em que sai.
5. **Contraste.** O guia usa 4,5:1 nas cores de matéria e o app pede 5:1 nos botões cheios. Confira cada cor no Conferir e me traga o ajuste mínimo das que não passam.
6. **O que falta desenhar.** A janela solta do chat lateral e a barra de título de 43 px com os botões do Windows e do Linux não têm quadro. Proponha pelo design system, com captura, dentro da fatia delas.

Depois me mostre: as fatias, o que muda e o que fica em cada tela, os ids que mudam e os testes que mudam de propósito. Espere meu OK.

## Fatias

Siga a tabela do `README.md`, com três ajustes:

- Primeiro a base (tokens, fonte, peças, ícone), depois a tela principal inteira, e só então o resto. Pare para eu ver o app no fim da base e no fim da tela principal.
- Mudança só visual e mudança de comportamento vão em commits separados.
- O que mexe em dado salvo ou em lei do Bend vem por último dentro da fatia, com migração e teste.

As mudanças marcadas como **confirmar** em `redesign-comportamento.md` precisam do meu sim antes da fatia delas.

Cada fatia termina com: testes da área, capturas em claro e escuro a 1440 e 1024 px, a mesma tela em português e inglês, o CSS antigo que ela substituiu apagado e uma linha no `ESTADO.md`. Use WebKit nas capturas do Mac; o CI cobre Windows e Linux.

## Quem faz o quê

Você é o orquestrador, em Opus 5.6 com esforço médio. **Autorizo subagentes nesta sessão, no máximo 2 ao mesmo tempo:**

| Quem | Para quê |
| --- | --- |
| Você | Fatia 0, tokens e peças básicas, decisões, olhar toda captura, integrar |
| Sonnet 5.6 médio | Tela que só aplica peças prontas, textos PT e EN, testes, limpeza de CSS |
| Opus 5.6 baixo ou médio | Abas, tutor e caixa de mensagem, controles do PDF, configuração inicial, leis em Bend |

- Os dois só rodam juntos se não tocarem nos mesmos arquivos. Na base, nenhum: tudo depende dela.
- Cada pedido leva: a fatia, os arquivos permitidos, os quadros do protótipo, as regras do design que se aplicam, os testes e o que conta como pronto. Peça de volta um resumo curto, não o diff.
- Você abre as capturas ao lado do protótipo antes de aceitar. "Teste verde" não basta.
- Dúvida de design volta para você, nunca é resolvida no improviso. Se nem o design system responder, me pergunte.
- Conserto de poucas linhas você faz direto.

## Cuidados com o Mac

- App só pelo isolamento de captura, `cargo test` com `HOME` temporário, e um build por vez, pelo `pesado.sh`.
- Rode os testes da área durante o trabalho; a suíte completa, uma vez no fim da fatia.
- Encerre só o que você abriu, pelo PID.

## Comece assim

Leia o material, faça a fatia 0 e me mostre o plano.
