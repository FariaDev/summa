# Rodada sem dicas — estudo para implementar (#251)

**Status:** estudo; nada aqui muda o app. A implementação espera a
[#241](https://github.com/FariaDev/summa/issues/241) entrar na `main`.
**Base lida:** `9d38f69`. **Issue:** [#251](https://github.com/FariaDev/summa/issues/251).

## 1. O que é

Quando faltam de zero a sete dias para a prova, a Mesa oferece **Rodada sem dicas** no
Plano e no aviso de prova. Só começa se o aluno aceitar. Ele abre um Simulado
em PDF, resolve no Xournal++, captura com **Conferir**, confere o anexo e
escolhe **Entregar**. O **Vai junto** mostra “Sem dicas até você entregar”.
Depois, a correção oferece **Guardar para revisar** em cada questão errada.

## 2. Decisões

### 2.1. Como separar o gabarito

O [guia de PDF do tutor](../../desk/src/extensions/tutor-pdf/guide.mjs) hoje
pede `## Gabarito` no mesmo Markdown dos enunciados. A opção de página separada
só muda a paginação: a resposta continua na prévia, no PDF e no histórico do
tutor que a escreveu. Não serve como bloqueio.

| Opção | Consequência |
| --- | --- |
| Esconder a última página | Barato, mas o mesmo PDF ainda pode ser exportado, lido ou buscado; o tutor já conhece a resposta. |
| Gerar tudo no início em um trabalho isolado | Preserva um gabarito fixo desde a criação, mas exige impedir que o texto vá à sessão, ao diálogo de PDF, à biblioteca e às ferramentas. |
| **Gerar o gabarito só depois de Entregar — recomendada** | Antes da entrega não existe gabarito da rodada para a Mesa acidentalmente mostrar ou enviar. Em troca, a correção espera por uma chamada ao tutor. |

Na rodada, o contrato de geração pede **só enunciados e alternativas sem
marcação**, sem dicas, soluções ou texto solto no chat. A Mesa aceita uma
estrutura de questões numeradas sem campos de resposta e monta o Simulado com
o [modelo existente](../../core/materialmodel.bend); o diálogo normal, que
aceita Markdown completo, fica como está. Congelam-se os enunciados e seus IDs
quando o aluno começa. Depois de aceitar a entrega, o tutor gera o gabarito
pelos enunciados congelados, sem usar a tentativa como fonte da resposta; a
correção compara tentativa e gabarito pelos mesmos IDs. Se a correção falhar,
repeti-la não exige reenviar a captura nem trocar o gabarito já aceito.

A Mesa pode validar o formato e impedir a publicação ou o envio de um
gabarito formal; não pode provar que um enunciado gerado pelo tutor não
contém uma dica disfarçada no próprio texto.

### 2.2. Sessão nova ou modo da atual

| Opção | Consequência |
| --- | --- |
| Modo da sessão atual | Mantém a conversa aberta, mas o histórico e os anexos podem já trazer dicas; sair do modo pode misturar a correção com a conversa anterior. |
| **Sessão nova na mesma matéria, em modo prova — recomendada** | Mantém acesso aos materiais autorizados da matéria sem importar histórico, rascunho, fila nem anexos. A conversa anterior continua retomável. |

Usar o fluxo de [nova sessão](../../desk/src/course-conversations.mjs), sem
`carryFrom`. Persistir o estado da rodada por matéria e sessão, não em
`config.json` nem numa flag global. Reabrir a sessão retoma a rodada no mesmo
estado; trocar de sessão não leva o modo junto nem equivale a entregar.

### 2.3. Se o aluno pedir uma dica

| Opção | Consequência |
| --- | --- |
| **Recusar na rodada e explicar — recomendada** | A Mesa avisa localmente “Sem dicas até você entregar” e oferece continuar ou sair da rodada. Sair não revela o gabarito. |
| Avisar e deixar o aluno enviar mesmo assim | Preserva o fluxo normal de conversa, mas deixa de ser uma rodada sem dicas se o tutor responder. |
| Deixar passar e registrar | Serve como anotação retrospectiva, mas não protege a tentativa. Exigiria ainda decidir o que conta como dica. |

Durante a tentativa, não encaminhar texto livre ao tutor **da rodada**:
não tentar adivinhar se a mensagem é uma dica. O aluno ainda pode anexar ou
refazer a captura. A única ação de envio da rodada é **Entregar**.
A instrução do modo prova é da Mesa, não do `TUTOR.md` do aluno nem uma
mensagem editável: não dar dica nem solução antes da entrega. A restrição
não vale para outras sessões; a rodada é opt-in, não um bloqueio da Mesa toda.

## 3. Onde implementar, depois da #241

1. **Oferta e estado visível.** Em [Plano](../../desk/src/study/study-plan-view.mjs)
   e no [aviso de prova](../../desk/src/study/exam-context-notice.mjs), somar
   a ação apenas na janela de 0–7 dias, reutilizando a vaga do
   [Contexto](../../desk/src/context-notice.mjs)
   ([#248](https://github.com/FariaDev/summa/issues/248) /
   [#249](https://github.com/FariaDev/summa/issues/249)). No
   [Vai junto](../../desk/src/context-dock.mjs), mostrar o modo ativo,
   independente da opção de enviar contexto de estudo. Textos em `pt-BR` e `en`.
2. **Sessão, PDF e entrega.** Um host da rodada guarda estado, ID do PDF,
   questões e captura aceita por sessão. Reutilizar o modelo Simulado,
   [Conferir](../../desk/src/chat/chat-conferir.mjs) e sua trava de
   matéria/sessão. Capturar ou anexar não entrega. **Entregar** valida a
   captura da rodada no host e persiste a tentativa antes de pedir o
   gabarito. Aplicar a trava no [envio do tutor](../../desk/tutor-prompt-host.cjs),
   inclusive para fila e atalhos; colocar a instrução junto aos
   [prompts da Mesa](../../desk/src/agents/desk-prompts.cjs). O PDF que vai
   ao leitor, à prévia e à biblioteca só tem as questões; um eventual
   gabarito interno não entra no alcance de `ler_pdf`/busca.
3. **Núcleo e provas.** Confirmar a API que a #241 entregar. Reaproveitar a
   lei 3 prevista lá (`respostaVisivel` é falsa sem tentativa), passando
   como tentativa **só** a entrega aceita e persistida desta rodada.
   No núcleo da rodada (proposta: `core/rodadasemdicas.bend`), com leis em
   `core/laws/` e provas em `core/proofs/`, provar: sem entrega aceita
   não há acesso ao gabarito na tela nem no contexto/ferramentas do tutor;
   captura, envio comum, abandono e entrega de outra rodada não liberam
   nada; após a entrega válida, a correção pode usar o gabarito da própria
   rodada. O host aplica a mesma decisão nas saídas; as provas não
   substituem testes de IPC e de janela. Regenerar `desk/src/generated/`.
4. **Correção e Caderno.** Cada erro oferece o diálogo
   [Guardar para revisar](../../desk/src/review.mjs) com questão, referência
   e a sugestão de `errorKind` da [fatia 1](https://github.com/FariaDev/summa/issues/246).
   O aluno confirma ou muda o tipo e decide se grava: não criar item sozinho.
   Testar 7/8 dias, início opt-in, recusa sem turno, tentativa sem gabarito
   na prévia/PDF/envio, troca de sessão e reload, entrega válida e
   classificação de uma questão errada.

## 4. Fora do escopo

Cronômetro, nota, policiamento de outras sessões, mudança no Simulado comum
ou nas regras da #241. Neste PR entram só as decisões; código, testes da
rodada e evidência visual ficam para o PR de implementação.
