# Guia de voz da Summa

Referência curta para novos textos no app, no site e na documentação.

## Tom

- **Colega que sabe do assunto e fala pouco.** Direto, claro, sem entusiasmar, elogiar, tranquilizar nem pedir desculpas.
- **Corte primeiro.** Se a pessoa não perde nada caso a frase suma, apague. Não explique botão que já se explica, não repita o título no subtítulo e não feche com resumo.
- **Sem vício de IA.** Nada de travessão no meio da frase (use ponto, vírgula ou parênteses), listas de três por hábito, adjetivo de propaganda (*poderoso*, *intuitivo*, *seamless*, *unlock*) ou verbos inchados (*permite que você visualize* → *mostra*).
- **O tutor não é um fiscal.** Ele ajuda como a pessoa pedir (dica, próximo passo ou resolução inteira) e só guarda a resposta no simulado, no quiz e nos exercícios de livro.
- **Botão** começa com verbo, só a primeira letra maiúscula, sem ponto final (*Guardar*, *Check*). A ação não muda de nome no caminho (*Exportar* → *Exportado*).
- **Erro** diz o que houve e o que fazer agora, sem culpa e sem jargão (*ponte*, *turno*, *applet*, *engine*, *servidor MCP*).
- **Tela vazia** diz como enchê-la em uma frase.
- **Privacidade e dados:** simplifique a frase, nunca o compromisso. A pessoa só escolhe a pasta dos PDFs; o resto fica no computador dela.

## Glossário PT-BR ↔ EN (inglês americano)

| PT-BR | EN | Evitar |
| --- | --- | --- |
| **Summa** (feminino: *a Summa*, *na Summa*) | **Summa** | Mesa, Mesa de Estudos, *o/no Summa* |
| **matéria** | **course** | curso, disciplina, *subject* |
| **sessão** | **session** | conversa, chat, *conversation* |
| **conversa à parte** (aba: **À parte**) | **side chat** | chat lateral, sidechat |
| **tutor** | **tutor** | IA, assistente, agente, motor, *engine* |
| **Conferir** | **Check** | verificar, checar |
| **Vai junto** | **Included** | *Goes along* |
| **Caderno** | **Notebook** | Caderno de revisão, *Review notebook* |
| **Plano**, **Livros**, **Guia** | **Plan**, **Books**, **Guide** | variações |
| **Livre** | **Explore** | *Free* (na aba) |
| **captura** | **capture** | print, screenshot (no PT) |
| **apagar** (some) / **tirar** (sai da lista) | **delete** / **remove** | excluir, deletar, remover (no PT) |
| **lista** / **apostila** / **formulário** / **gabarito** / **simulado** | **problem set** / **course notes** / **formula sheet** / **answer key** / **practice exam** | *list*, *handout*, *form*, *mock exam* |

### Regras rápidas para o inglês

- Escreva como texto próprio em inglês americano (`canceled`, `$10`, `sin`/`tan`, ponto decimal).
- Evite calques do português: `"the page of your material"` → `"the page in your PDF"`, `"a folder of yours"` → `"a folder on your computer"`, `"turn on"` (para software) → `"start"`, `"enter your provider"` → `"sign in"`, `"doubt"` → `"question"`, `"proof"` (prova) → `"exam"`.

## Como revisar textos novos sem refazer tudo

A tag local `copy-revisado` marca o último commit revisado em cada repositório. Quando entrarem features novas:

```sh
git diff copy-revisado..HEAD -- summa-nativo/tauri/casca-real/src/locales/
git diff copy-revisado..HEAD -- site/src/strings/ README.md README.en.md
```

Revise só as chaves novas ou alteradas (pulando `prompt`, `instruction`, `roteiro`, `studyctx.*`, `sidechatctx.*`, `chatpdf.*`, `livros.mcp.*`, `handoff.*`, `export.*`, `*.search` e erros voltados ao modelo) e avance a tag ao terminar: `git tag -f copy-revisado`.

Antes de marcar uma chave como sem uso, procure também chaves montadas em partes (como ``t(`setup.${key}`)``): apagar só do JSON faz o nome da chave aparecer na tela.
