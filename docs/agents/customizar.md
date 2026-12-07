# Customizar a Mesa para um usuário

Onde mora o `config.json` local, o schema do bloco `desk` e o que não cabe no
JSON. Consulte quando o pedido for ajustar a mesa de outra pessoa.

Regra de partida: preferir `config.json` a editar `renderer.mjs` /
`index.html`. Só mexa no código se o pedido não couber no schema abaixo.

## Customizar para este usuário

Peça (ou infira) matérias, pastas de PDF, se quer um ou dois leitores, e como o arquivo do enunciado/formulário se chama. Aí edite o `config.json` **local**, não o repositório, a menos que o usuário queira versionar o dele.

Onde está o arquivo:

- macOS: `~/Library/Application Support/Mesa de Estudos/config.json`
- Windows: `%APPDATA%/Mesa de Estudos/config.json`
- Se `LEARNING_DESK_RUNTIME` estiver definido: `<runtime>/config.json`

A UI **Ajustes → Configurações** muda pastas, nomes de matéria, título e flags do bloco `desk`, além de um ou dois leitores, seus nomes, termos de preferência e botão do segundo leitor. A janela tem cinco seções na lateral: Matérias, Leitores, Recursos da mesa, Aparência e avisos, Pastas e programas. O tema Sistema/Claro/Escuro, a cor de acento, o tamanho do texto e a largura da coluna de leitura do chat e o tom da página escura do PDF (Inverter ou Suave) ficam em Aparência e avisos, valem na hora e são estado de interface, não campo do `config.json` (Cancelar não os desfaz). O botão de Página escura no leitor continua ligando e desligando; a escolha só define como a página fica. As demais mudanças entram ao salvar; Cancelar e Esc descartam as edições de todas as seções, e matéria com nome sem pasta (ou nome repetido) mostra o erro ao lado do campo em vez de salvar. Após editar o JSON externamente, reabra o app.

### Schema (`desk`)

Defaults (o jeito do autor — deixe assim se o usuário não pediu o contrário):

```json
{
  "desk": {
    "title": "Mesa de Estudos",
    "calculator": true,
    "xournal": true,
    "conferir": true,
    "refsToggle": true,
    "endDay": true,
    "studyContext": true,
    "notebookTab": true,
    "geogebraTab": true,
    "booksTab": true,
    "freeTab": true,
    "planTab": true,
    "panels": [
      { "label": "Enunciado", "prefer": ["Limites"] },
      { "label": "Formulário & apoio", "prefer": ["Formul"], "toggle": "Formulário" }
    ]
  }
}
```

| Campo | Efeito |
|---|---|
| `title` | Nome na barra e no título da janela |
| `calculator` | `false` esconde a calculadora |
| `refsToggle` | `false` esconde o botão Referências (as referências continuam indo ao tutor e aparecem no resumo de Mais opções → Contexto) |
| `endDay` | `false` esconde Encerrar por hoje |
| `studyContext` | `false` esconde a edição do contexto no submenu Mais opções → Contexto (questão ativa e Rascunho `.xopp`) e tira matéria, questão e rascunho do que vai com a mensagem |
| `notebookTab`, `geogebraTab`, `booksTab`, `freeTab`, `planTab` | `false` esconde a aba Caderno, GeoGebra, Livros, Livre ou o Plano de estudo (#326). Nada se apaga; religar devolve a aba. Sem GeoGebra, os gráficos saem no Quadro ou em SVG no chat. Sem matéria, a Livre aparece mesmo com `freeTab: false` |
| `xournal` | `false` esconde o botão Xournal++ |
| `conferir` | `false` esconde Conferir Xournal++ |
| `panels` | 1 ou 2 leitores. `label` é o título do painel. `prefer` são trechos do nome do PDF (sem acento importa; “Limites” pega `Limites.pdf`). O 1º painel pega o primeiro `prefer`; se não houver, um arquivo que não case com o outro painel. `toggle` é o texto do botão que recolhe o 2º painel. Um item só em `panels` = um PDF. |

`courses` (já na Configurações): `id`, `name` (rótulo), `path` (pasta de PDFs, com ou sem `_state.md`) e o opcional `color`, em hex `#rrggbb`. Valor inválido é ignorado com aviso no log, e a matéria continua sem cor (#166).

`hiddenCourses` é gerido pelas Configurações (#516): lista `{id, path}` das matérias removidas que continuam no cofre, para a descoberta de `<vault>/Courses` não trazê-las de volta. Re-adicionar a mesma pasta na interface tira a entrada; a pasta nunca é apagada pelo app.

O editor de leitores preserva campos extras ao salvar. Campos vazios de nome, preferência e botão herdam os defaults normalizados; não representam preferência vazia. O chat lateral abre pelo cabeçalho do tutor e pode abrir também com um leitor; o segundo leitor se recolhe pelo menu Estudar e reabre pela faixa que fica no lugar dele. Seu histórico/rascunho ficam em `runtime/sidechats/`, escopados à conversa principal e matéria. Retomar não deve renovar o contexto herdado: use a ação explícita de atualização. Não reutilize a ponte, fila, permissões ou estado de envio do principal.

Tutor: copie e edite `desk/templates/TUTOR.md` e `LEARNER.md` para a pasta de dados do usuário (ou a matéria). Não edite os templates do repo salvo pedido explícito.

### Exemplos de pedido

- “Só uma lista de exercícios, sem formulário” → `"panels": [{ "label": "Lista", "prefer": ["lista", "exerc"] }]`
- “O enunciado é a prova, o apoio é a tabela” → `prefer: ["prova"]` e `prefer: ["tabela"]`
- “Não uso Xournal++” → `"xournal": false, "conferir": false`
- “Renomeia para Mesa da Ana” → `"title": "Mesa da Ana"`

### Fora do `config.json`

- Idioma da interface e do tutor: estado de interface (`desk.json`, `uiLanguage` e `tutorLanguage`), mudado em Configurações → Aparência e avisos. As frases vivem em `desk/src/locales/pt-BR.json` e `en.json`; para outro texto edite o catálogo, não o HTML.
- Chave dos modelos grátis do OpenCode Zen: cofre do sistema, não o JSON (política de dados por modelo em `desk/free-models.json`; veja `docs/manual/modelos-gratuitos.md`).

### O que não cabe no JSON

Traduzir a UI para uma terceira língua (a Mesa fala português e inglês; veja acima), mudar o número de painéis para 3+, ou colocar tinta dentro da mesa. Explique o limite e, se o usuário insistir, altere o mínimo em `desk/index.html` / `desk/style.css` / `desk/renderer.mjs` numa cópia local — não force isso no default do autor.
