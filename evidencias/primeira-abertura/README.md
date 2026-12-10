# Primeira abertura limpa — evidências

Prova da primeira abertura de um usuário novo em computador limpo, nos três
sistemas, pelo workflow `Primeira abertura limpa`
(`.github/workflows/primeira-abertura.yml`, matriz macOS/Windows/Linux ×
sem OpenCode / com OpenCode sem conta) e pelo teste de janela
`desk/tests/primeira-abertura-limpa-ui.mjs`.

Run verde dos seis jobs (head `760bbae8`):
<https://github.com/FariaDev/summa/actions/runs/48438314276>

Em cada pasta `<sistema>-<caso>.json` vai o resumo do caso (tempos, textos
visíveis de Boas-vindas/Tutor/Pronto, botões e erros) e as capturas em
1440×900: `welcome-claro/escuro` (a primeira tela), `tutor-*` (o passo do
tutor no estado do caso) e `ready-claro` (o resumo final). Caminho real de
runner/runtime aparece mascarado nas capturas e substituído por
`<runtime-temporario>` / `<binario-opencode-fixado>` nos JSONs.

| Sistema × caso | Primeira tela | Tempo até ela | Tutor | Erros |
|---|---|---|---|---|
| macOS · sem OpenCode | Boas-vindas PT, assistente completo | 1.8 s | instalou em 2.2 s → “Chamar o tutor” | nenhum (página, console, desk.log) |
| macOS · com OpenCode, sem conta | Boas-vindas PT, assistente completo | 11.3 s | provedores listados (“Não conectado”); serve real ligado em 2.8 s | nenhum (página, console, desk.log) |
| Windows · sem OpenCode | Boas-vindas PT, assistente completo | 7.5 s | instalou em 4.2 s → “Chamar o tutor” | nenhum (página, console, desk.log) |
| Windows · com OpenCode, sem conta | Boas-vindas PT, assistente completo | 5.7 s | provedores listados (“Não conectado”); serve real ligado em 1.7 s | nenhum (página, console, desk.log) |
| Linux · sem OpenCode | Boas-vindas PT, assistente completo | 1.4 s | instalou em 4.8 s → “Chamar o tutor” | nenhum (página, console, desk.log) |
| Linux · com OpenCode, sem conta | Boas-vindas PT, assistente completo | 2.0 s | provedores listados (“Não conectado”); serve real ligado em 1.3 s | nenhum (página, console, desk.log) |

O que cada caso pede, na ordem: Boas-vindas (idioma, tema, cor de acento;
“Estudar sem matéria” sai daí) → passeio (ou “Pular a explicação”) → nome da
matéria → pasta dos PDFs → tutor (opcional) → abas → Pronto. Nenhum passo
ficou preso, nenhum botão principal ficou morto e nenhum texto em inglês
apareceu na versão PT. A pasta das notas
sugerida foi `Documentos/Summa` do HOME temporário nos três sistemas
(`Documents/Summa` no macOS/Linux do runner, `Documents\Summa` no Windows),
sem ser criada antes do clique final.

Sem OpenCode, o passo do tutor diz “Nenhum tutor instalado. Instale o
OpenCode para começar.”, oferece **Instalar o OpenCode** (a prova clica:
baixa a cópia fixada 2.4.6 com integridade conferida para o runtime
temporário) e, instalado, troca para **Chamar o tutor** liberado.

Com o OpenCode real instalado e nenhuma conta, o passo diz “Encontrado:
OpenCode” e lista as contas ainda desligado — **Entrar com uma conta**:
ChatGPT (OpenAI) e Grok (xAI) como “Não conectado”, cada um com o comando
`<binário> auth login <serviço>` e botão **Copiar**, mais “Outro serviço
(navegador ou chave de API)”. **Chamar o tutor** sobe o serve real sem conta
(o estado vira “Tutor ligado”); o comando de login também aparece no Pronto
enquanto o tutor está desligado, com o caminho do binário do sistema
(`opencode.exe` no Windows).

## O que esta prova não cobre

- O app como a pessoa recebe: instalador/.app/AppImage, Gatekeeper e a
  primeira abertura do binário baixado são dos workflows de instalador e do
  ensaio da #818. Aqui roda do código-fonte sob o harness de testes
  (`DESK_TEST`), como todo `npm run ui`.
- O boot literalmente sem arquivo: sob automação, a trava do cofre real
  (#571) recusa o boot sem `config.json` e sem `LEARNING_VAULT`. O cenário
  semeia só `runtimePath` temporário e `courses: []` (mesmo encanamento do
  `first-run-ui`): nenhum vault, matéria ou caminho de usuário.
- O login em si: nenhum OAuth foi feito (não há conta nos runners); os
  botões **Copiar** foram conferidos visíveis e liberados, não clicados.

## Para decisão (observações, sem conserto nesta leva)

1. Quem clica em **Chamar o tutor** antes de entrar numa conta vê o painel
   de contas sumir (o passo vira “O tutor está ligado.”) e o comando de
   login do Pronto também some. A conta continua acessível depois
   (Configurações/chat), mas o passo deixa de ser o lugar do login nesse
   caminho. Vale manter?
2. Na lista do passo, os provedores em destaque oferecem **copiar o comando
   de login para o terminal**, não um “Entrar” dentro do app (os demais
   serviços ficam atrás de “Outro serviço”). O `desk/SETUP.md` descreve o
   passo como a lista de contas com **Entrar** ou **Usar uma chave de
   API** — alinhar texto ou comportamento?
3. O tempo até a primeira tela variou bastante entre runners (1.4 s–11.3 s
   na run verde; o caso com OpenCode no macOS foi o mais lento, com a
   conferência de versão do binário no boot). Sem reproduzir em máquina
   limpa real, fica como observação de medição, não como defeito.
