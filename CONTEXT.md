# Summa

App local para estudar ao lado do Xournal++: junta os PDFs da matéria e um tutor num lugar só. Este glossário fixa as palavras que a interface e o código usam para as mesmas coisas.

## Language

### Tela

**Summa**:
O app e a sua janela principal. Não nomeia menu nem painel.
_Avoid_: Mesa, Mesa de Estudos

**Leitor**:
Painel que mostra um PDF. A tela tem um ou dois.
_Avoid_: painel de PDF, visualizador

**Rótulo do leitor**:
Nome que o usuário dá a cada leitor na configuração (ex.: "Enunciado", "Formulário & apoio").
_Avoid_: título do painel

**Material**:
Qualquer PDF aberto num leitor.
_Avoid_: arquivo, documento

**Referências**:
A inclusão dos materiais abertos (e da página atual) no que é enviado ao tutor. Nunca significa mostrar ou esconder um leitor.
_Avoid_: contexto do PDF

**Vai junto** (EN: **Included**):
A linha embaixo da caixa de mensagem que diz o que segue com a próxima mensagem: matéria, questão ativa, rascunho e os materiais abertos com a página. Acompanha o alternador de Referências; "Editar" abre o contexto de estudo.
_Avoid_: contexto enviado, resumo de contexto, Goes along

**Contexto de estudo**:
A questão ativa (lista/exercício) e o rascunho .xopp associado, que vão com a mensagem. Some da mensagem quando `studyContext` está desligado.

**Matéria** (EN: **Course**):
Unidade de estudo com nome e pasta de PDFs; é o que as abas trocam.
_Avoid_: curso, disciplina, subject

### Tutor

**Tutor**:
Quem acompanha o estudo na interface.
_Avoid_: Pi (só ao falar de sessão antiga), IA, assistente, agente, motor

**Pi**:
Programa de tutor aposentado. Sessões JSONL antigas continuam legíveis, mas a Summa não o inicia nem o oferece.

**Sessão** (EN: **Session**):
Uma sessão de estudo: a sequência de mensagens com o tutor dentro de uma matéria, que pode ser retomada depois.
_Avoid_: conversa (a Summa fala em sessão), chat, thread

**Conversa à parte** (aba **À parte**; EN: **Side chat**):
Conversa secundária, separada da sessão principal, com escopo e histórico próprios.
_Avoid_: chat lateral, sidechat

**Conferir** (EN: **Check**):
Capturar a janela do Xournal++ (ou do programa escolhido) e anexá-la à próxima mensagem para o tutor ver o que foi escrito à mão.
_Avoid_: verificar, checar, print, screenshot
