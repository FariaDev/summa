# Summa

O **OpenCode** é o motor visível e o padrão. O código do Claude Code continua no repositório para testes e sessões antigas, mas não aparece nesta versão; o Pi foi aposentado e sessões JSONL antigas abrem só para leitura. Cada conversa guarda seu motor; sem escolha, a Mesa usa o motor visível (`visible-engines.cjs`).

A versão atual é a `1.5.0` (`package.json`). Feche a Mesa instalada e execute `npm start` em `desk/` para rodar o código. Implementar e testar não atualiza automaticamente o aplicativo instalado.

O código do Claude usa o SDK oficial `0.3.314` e o Claude Code instalado (faixa aceita em `src/tested-versions.json`: de `2.1.296` até a série `2.1`), sem passar pelo motor local. O caminho do executável é detectado sozinho (o campo em Configurações → Pastas e programas só aparece com o motor visível, fora de produção). `npm run doctor:claude` verifica instalação, versão e estado de login; para o Claude, a Mesa não faz login nem guarda tokens. Para o teste autenticado, faça login no Claude Code original. Após conectar, Modelo usa o catálogo nativo do Claude Code; Esforço aparece quando o modelo declara suporte. A escolha fica na conversa e “Padrão do Claude Code” devolve o controle ao padrão nativo. Em **Mais opções** do tutor, a compactação manual é do motor e a automática não tem controle (Claude e OpenCode compactam sozinhos). Quiz e perguntas do tutor aparecem como cartões na Mesa, com opções ou resposta livre; o resultado chega numa mensagem nova quando você conclui, sem prender a resposta.

Antes da assinatura, os testes usam dados artificiais e um SDK simulado (`npm run test:claude-ui`). Envio incerto segura a fila e não é repetido automaticamente. Histórico Claude é lido pela API oficial e mantido como cache de exibição; conversas antigas continuam legíveis.

Aplicativo local de apoio ao Xournal++: dois PDFs independentes, calculadora e tutor na mesma janela. O Xournal++ continua separado, como editor de escrita. No Windows os PDFs, a calculadora, o tutor e o Conferir Xournal++ funcionam (a captura usa o PowerShell do sistema).

Definição fechada em 2026-09-06: mesa de referências + Xournal++, não um canvas de tinta dentro do app. Ver [`../AGENTS.md`](../AGENTS.md).

## Uso

Abra **Summa.app**. Arraste a mesa para a tela de referências e mantenha o Xournal++ na outra tela.

- **Livre** é a primeira aba: use-a para um assunto avulso, com ou sem PDF. Cada conversa guarda título, materiais e rascunho próprios; o seletor de conversas retoma a sessão anterior. **Abrir PDF** copia o arquivo para a sessão e preserva o original.
- Peça no chat “gere um PDF sobre…” ou use **PDF pelo tutor** em Livre ou dentro de uma matéria: o tutor escreve o título e o conteúdo na prévia editável; você revisa e clica em **Salvar PDF e abrir**. A prévia fica guardada por conversa até o salvamento. Na matéria, o PDF fica em **Materiais da Mesa**, dentro da pasta configurada, e aparece na biblioteca. O tutor pode usar materiais acessíveis da conversa como referência de conteúdo; a geração em Markdown/LaTeX não reproduz exatamente a diagramação de uma lista existente.
- No Livre, **Montar PDF** permite colar Markdown/LaTeX ou escolher uma resposta e revisar antes de salvar. **Adicionar à matéria…** copia um PDF da sessão para uma matéria existente; a sessão e o PDF original continuam disponíveis. **Criar matéria** pede nome e pasta e transfere conversa e materiais para uma nova aba. Reabrir a sessão promovida leva à matéria criada.
- **Sessões**, no título da sessão do cabeçalho do tutor, reúne estudos de todas as matérias e do Livre. Busque pelo texto, filtre por matéria/assunto/favoritos, dê títulos e retome uma sessão; cada sessão mantém seu rascunho e layout. Não há expiração por idade.
- O menu **Estudar** reúne **Buscar estudos · Revisar hoje · Anotações · Estatísticas · Backup · Compartilhar** (e **PDF pelo tutor**). A busca local inclui textos de PDFs, conversas, assuntos, favoritos, notas e questões do Caderno; resultados abrem a matéria e a conversa correspondentes. Índices limitados mostram aviso de busca parcial. `Ctrl+Shift+F` abre a busca geral.
- Em **Buscar nos estudos**, digite para procurar. Use os seletores **Matéria** e **Conteúdo** para afunilar; **Limpar filtros** volta à busca geral sem apagar o texto. Para procurar dentro de PDFs, escolha a matéria correspondente.
- **Anotações** guarda notas e dúvidas por material/página sem editar o PDF. `Ctrl+Shift+N` abre o painel. **Revisar hoje** mostra questões vencidas do Caderno da matéria ativa; Errei/Difícil/Bom/Fácil registram a revisão e a próxima data. Referências ausentes continuam visíveis. **Semelhante** e **Tentar de novo** preenchem o composer para você revisar antes de enviar.
- Em **Estatísticas**, clique em **Iniciar sessão** para medir tempo ativo de estudo. A Mesa desconta pausas, ociosidade e suspensão; histórico anterior não ganha horas estimadas. O painel permite filtrar por matéria e período e mostra perguntas aceitas e tokens informados pelo provedor; valores não informados aparecem como indisponíveis.
- **Backup** escolhe uma pasta dedicada para cópias com versões, backup automático e prévia de restauração. O Git é opcional, em pasta própria, com envio remoto manual pela autenticação do seu Git. **Compartilhar** exporta um arquivo `.mesa-materia` com materiais e dados de estudo; incluir conversas é opcional. Importar cria uma matéria independente. Consulte os [contratos e limites de portabilidade](src/study-data/README.md).
- **Enunciado** e **Formulário & apoio** têm arquivo, página, zoom e busca independentes.
- Use `＋` no leitor para abrir outro PDF local. A biblioteca inicial usa os PDFs de Cálculo I.
- O chat lateral abre e fecha pelo botão do cabeçalho do tutor (e pelo **×** do próprio chat) e ocupa o lugar do Formulário; não há barra de abas de apoio. Com dois leitores, o Formulário recolhido vira uma faixa que o reabre, e o menu **Estudar** também o alterna. Abrir e fechar o chat conserva documento, página, zoom e rolagem do Formulário. O lateral também está disponível com um único leitor.
- **Chat lateral** tem mensagens, rascunho, envio e **Parar** próprios; usa o motor da conversa principal (o visível é o OpenCode; o Claude continua no código, oculto) e também mostra quiz e perguntas como cartões. Ao criar, copia PDFs/páginas, questão e trechos recentes do principal. **Ver o contexto copiado** (em Mais opções do chat lateral) mostra as referências e o momento da cópia; **Atualizar contexto**, na linha de escopo acima da caixa, renova esse contexto explicitamente. **Levar à sessão principal** (em cada resposta) acrescenta a resposta ao rascunho principal sem enviar. **Chat lateral novo** inicia outro lateral e mantém o anterior guardado; envios incertos nunca são repetidos automaticamente.
- Arraste a divisória entre os PDFs e a conversa para ajustar a largura.
- **Citação que abre o material**: `Limites.pdf, p. 7` na resposta do tutor é clicável — abre o PDF naquela página (ou carrega o arquivo no leitor). O **Voltar** da cabeça do leitor desfaz o pulo; **Sumário e favoritos** reúne os favoritos nomeados da matéria e o sumário do documento.
- **Caderno de revisão**: em toda resposta do tutor, **Guardar para revisar** abre o diálogo já preenchido (questão da Lista ativa, sua última tentativa, o trecho selecionado como dificuldade e a página aberta como referência). O caderno abre pelo botão **Caderno** com a quantidade de itens no topo, ou pelo menu **Estudar → Caderno de revisão**, em aba (o mesmo canto do GeoGebra); cada item oferece **Semelhante** e **Tentar de novo** (escrevem o pedido no composer), editar (clique no título) e **Remover** (com confirmação).
- **Cabeçalho do tutor**: uma linha com o título da sessão (clique para listar as sessões da matéria), o **indicador de modelo e esforço** (ex.: *Sonnet · médio*, com o ponto de conexão; clique para trocar o modelo e o esforço, ou, com o tutor desligado, para chamá-lo), o chat lateral, **Sessão nova** e **Mais opções** — exportar em Markdown, **Encerrar por hoje**, uso de contexto, compactação automática, **Resumir o contexto agora** e recolher o tutor (⌘\). Modelo, Esforço e o resumo do contexto não ocupam mais espaço fixo na coluna. O **Modo compacto** (menu **Mesa** ou **⌘⇧D**) aperta os espaçamentos.
- **Chamar o tutor** inicia/retoma a sessão própria da mesa, usando a configuração e as credenciais já existentes.
- A mesa conecta ao tutor sozinha ao abrir e ao trocar de matéria pelas **abas de matérias no topo** (⌘1 abre Livre, ⌘2…⌘9 pula para as matérias seguintes, ⌘Tab alterna, ⌘T abre as Configurações para criar matéria). O título da sessão, no cabeçalho do tutor, abre uma lista com título, data, trecho e motor; selecionar reabre a conversa, preservando rascunho, fila e anexos pelo fluxo existente. **Como usar** (⌘ /) lista o fluxo e os atalhos.
- Digite uma pergunta e envie com **⏎** (**⇧⏎** quebra linha). Com o tutor trabalhando, **⏎** enfileira a próxima mensagem — a faixa acima do campo deixa editar ou tirar da fila antes da vez — e **⌘⏎** interrompe e envia na hora. A fila fica salva no disco, por conversa e com os anexos: fechar e reabrir a mesa devolve os itens na faixa, marcados como **Recuperadas** e segurados — nada sai sozinho; **Enviar agora** libera e **Limpar** descarta (com confirmação). O botão **Referências** acrescenta caminhos e páginas abertos como contexto. Os conteúdos não são enviados em toda pergunta: o tutor usa as ferramentas da Mesa (ler PDF, buscar, listar materiais) quando precisa.
- Gráficos e diagramas da conversa (cerca `plot` e SVG) aparecem embutidos; clique para ampliar.
- Quiz e pergunta da Mesa aparecem como cartão na conversa (nos motores): clique na resposta, marque várias ou escreva a resposta. A resposta certa fica escondida até você concluir; a correção e a explicação saem no cartão e o tutor recebe o resultado numa mensagem nova, sem prender o turno. Recarregar a conversa preserva o cartão e o rascunho.
- O **diário do turno** mostra o que o tutor está fazendo: pensamento (prévia rápida ao vivo; com o passo aberto, o texto completo cresce e acompanha o fim — só para de seguir se você rolar para cima), buscas na web com a consulta e os links, consultas a referências e outras ferramentas viram passos. Enquanto trabalha, o diário fica aberto; ao terminar, recolhe numa linha — `Trabalhou por 41s · 1 busca` (ou `Você parou após Xs`) — clicável para revisar cada passo. Conversas antigas reabrem com o diário recolhido.
- Selecione um trecho da conversa (inclusive fórmulas) ou do texto de um PDF e clique em **Citar** para perguntar sobre aquilo. O trecho entra no campo de mensagem como citação Markdown, com as equações em LaTeX; trechos de PDF citam com o nome do arquivo e a página.
- Anexe imagens ao prompt pelo botão **Anexar**, colando (⌘V em qualquer ponto da mesa) ou arrastando para o chat. A miniatura fica acima do campo (clique nela para ver a imagem grande, como nas imagens da conversa) e pode ser removida antes do envio. Modelos sem visão recusam o anexo. A página atual de um PDF vai como imagem com o botão de câmera no título do leitor. Anexos acima de 1568 px por lado são reduzidos na hora, antes de entrar na fila (o GIF é enviado como veio).
- **Foto do celular** (o ícone de celular ao lado do Anexar) mostra um QR code: o celular, na mesma rede, abre um site local, tira a foto do caderno (ou escolhe da galeria) e ela cai na bandeja de anexos, em pé e sem GPS nem outros metadados. Nada é enviado sozinho. O site só existe com o popover aberto (token novo a cada vez) e desliga com 10 minutos sem uso; em rede de campus que isola aparelhos, use o hotspot do celular.
- A linha **Vai junto**, acima da caixa de mensagem, diz o que segue com a próxima mensagem — matéria, lista/questão ativa, `.xopp` e referências — e **Editar** abre a questão ativa e o rascunho. O que vai fica ligado àquela sessão.
- **Encerrar por hoje** grava o registro local da matéria primeiro (onde você parou, o próximo passo, a questão, o `.xopp` e as páginas) e só então avisa o tutor — sem tutor o registro fica igual. Na abertura seguinte a coluna do tutor diz onde você parou e o próximo passo: **Retomar** restaura a questão, a página e o `.xopp`, pré-preenche a mensagem e apaga o registro; **Sessão nova** abre outra sessão e deixa o registro guardado; **Esquecer** só apaga. Com o tutor desligado ou sem resposta a mesma coluna mostra o convite, o "Chamando o tutor" (com Cancelar) ou o motivo da falha (Chamar de novo, Ver o log, Ajustes do tutor).
- **Conferir Xournal++** (⌘⇧C) captura a janela do Xournal++ e anexa a imagem na bandeja de anexos — nada vai sozinho para o tutor: escreva sua mensagem e envie junto (uma imagem por captura). O texto digitado quando você chama o comando vira o rascunho da mensagem. A mesa verifica permissão e janela ao capturar; o modelo precisa aceitar imagens no envio. **Esc** interrompe a resposta.
- **←** e **→** levam à página anterior ou seguinte do PDF focado. Roda e trackpad percorrem continuamente todas as páginas, sem saltos. Pinça ou ⌘ + roda do mouse faz zoom; a posição de scroll é lembrada.
- A busca do PDF varre todas as páginas, destaca as ocorrências no texto e mostra um contador (`3/7`); clicar em **Buscar** de novo salta para a ocorrência seguinte, em ciclo. **⌘F** foca a busca do painel ativo; **Esc** limpa os destaques.
- **⌘\** recolhe ou mostra o chat para dar tela aos leitores (o botão **‹ tutor**, fixo no canto, devolve).
- Blocos de código nas respostas têm o botão **cópia** no canto para levar só o código para a área de transferência.
- No tema escuro, o botão de contraste na barra do leitor (ou **⌘⇧I**) inverte as cores da página; a escolha fica guardada por documento.
- O botão de girar na barra de cada leitor roda o PDF inteiro em 90° (0→90→180→270→0), somando à rotação nativa da página; a orientação fica guardada por documento e volta ao reabrir a Mesa.
- **Exportar sessão em Markdown** (em Mais opções do tutor) salva a conversa: por padrão na pasta `Summa` do vault, ou no destino escolhido na janela de salvar.
- Passe o mouse sobre uma mensagem e clique em **Copiar** para levar o texto original para a área de transferência.
- **Configurações → Aparência** oferece Sistema, Claro e Escuro; salvar aplica e guarda a escolha. O tema também troca pela busca de comandos (⌘K).
- Blocos de código no chat vêm com realce de sintaxe (JS/TS, Python, shell, JSON, SQL, HTML/CSS e outros) e a etiqueta da linguagem. O botão **cópia** leva o texto puro.
- O botão de seta no título de cada leitor **minimiza o PDF** (vira uma faixa de 38 px) e libera o espaço para o outro; a preferência fica guardada no layout.
- **Aba GeoGebra** no fim das abas: o applet completo da web (suite com gráficos, geometria e CAS), com **Print para o tutor** para anexar uma captura e **⌘⇧G** para pedir ao tutor uma conferência do applet (o modelo precisa aceitar imagens). O tutor executa comandos, lê a construção e captura o applet pela ferramenta `geogebra`, **com a aba fechada também**: a Mesa a abre sozinha e espera o applet ficar pronto. Cada pedido novo seu começa com o quadro vazio; a construção anterior (inclusive a sua) fica guardada, até três por matéria, e **Voltar à construção anterior** (na barra da aba) a restaura. Digite `@` na caixa do tutor para pedir uma ferramenta pelo nome (`@geogebra`, `@visualizar`, `@atividade`, `@pdf`): ela vira um chip e o tutor recebe a instrução de usá-la. A construção também é lembrada por matéria: a mesa captura um snapshot ao sair da aba e o restaura quando você volta. O carregamento do GeoGebra pede internet na primeira abertura.
- Modelo e Esforço ficam no indicador do cabeçalho do tutor (clique nele para trocar). Em **Mais opções** estão o uso de contexto e **Resumir o contexto agora**, ou digite **/compact** na mensagem (aceita instruções extras, ex.: `/compact foque na questão 7`). O medidor em **Mais opções** mostra quanto do contexto do modelo está em uso; passe o mouse para ver o consumido/total da conversa. A compactação automática não tem controle na Mesa: Claude e OpenCode compactam sozinhos quando precisam, e o item some. O histórico salvo continua disponível. A versão da Mesa aparece no rodapé da ajuda (⌘/).
- A calculadora é uma linha só no pé da coluna do tutor (campo, resultado e unidade, calcula ali mesmo); o botão à direita abre o painel com o ângulo RAD/GRAUS, o histórico e o guia. Aberta ou recolhida, ela lembra o estado entre aberturas. Com o painel aberto, arraste a divisória acima dele para redimensioná-lo; divisórias também aceitam as setas do teclado quando focadas. **Ajustes → Configurações** (⌘ ,) altera pastas, nomes das matérias, executáveis e recursos visíveis. A seção **Leitores** oferece um ou dois leitores, nomes, termos de preferência do PDF inicial e nome do botão do segundo leitor. As mudanças entram ao salvar; cancelar descarta as edições.
- Quando há uma atualização disponível, o aviso permanece no cabeçalho. Clique para abrir **Sobre**, ver as novidades e usar o fluxo de atualização existente.
- **Parar** interrompe a resposta e **segura** a fila — a faixa troca para **Enviar agora** / **Limpar** e nenhum item se perde. **Sessão nova** começa outra sessão, preservando o JSONL anterior.
- A calculadora aceita `+ - * / ^`, parênteses, `sqrt`, `abs`, `sin`, `cos`, `tan`, `sec`, `csc`, `cot`, `asin`, `acos`, `atan`, `ln`, `log`, `exp`, `pi` e `e`. Multiplicação é explícita: `2*pi`. RAD/GRAUS muda as funções trigonométricas e as inversas devolvem o ângulo na unidade escolhida (`asin(0.5)` dá `30` em GRAUS). Ângulos exatos saem exatos (`cos(90)` é `0`) e os polos ficam indefinidos (`tan(90)` vira `—` com aviso). O histórico permite reutilizar expressões.

## Dados e integração

As sessões Livre ficam em `runtime/free/<id>/`: `workspace.json` registra título, rascunho e materiais, enquanto o layout fica por sessão em `desk.json`. A criação de matéria usa um diário local em `runtime/free-promotions/` para concluir ou desfazer gravações interrompidas. A fila permanece segurada na retomada.

Fontes são abertas somente para leitura. O estado dos PDFs e a conversa ficam em `desk/.runtime/`. A fila do composer (itens e anexos) e o registro do Encerrar por hoje também: `.runtime/pending.json`, por conversa, e `.runtime/resume.json`, por matéria. A conversa do tutor é local; não assume uma sessão já aberta no terminal. Para exibir gráficos no chat, a mesa lê imagens somente dentro da área de aprendizado em `.runtime`; caminhos fora dela são ignorados.

Para preservar os registros existentes, a mesa cria um contexto de curso em `.runtime/learning/Courses/Calculus I`, com links para as políticas, fontes e extensões reais do vault. Os novos espelhos temporários ficam nessa área, e a limpeza normal do overlay não atinge as sessões antigas do curso. Mudanças nas políticas reais continuam sendo lidas.

O aplicativo usa o motor do tutor localmente. Preferências de modelo e credenciais permanecem no motor. Diálogos de extensões (seleção, confirmação, entrada e editor) são apresentados na mesa. Customizações exclusivas do terminal, como cabeçalhos TUI, não são renderizadas pelo RPC.

A imagem capturada é enviada ao provedor configurado no motor e pode persistir no JSONL. A captura inclui apenas a área visível da janela do Xournal++, sem páginas fora de vista. O macOS pode pedir permissão de Gravação de Tela para o processo que hospeda o aplicativo; a permissão do terminal não é automaticamente compartilhada. O macOS associa essa permissão à assinatura do app: assine o `.app` com um certificado do Keychain (o `install-app` usa um quando existe) para não reconceder a cada atualização — detalhes em [`SETUP.md`](SETUP.md). No Windows não há permissão a conceder: o PowerShell do sistema renderiza apenas a janela escolhida, mesmo encoberta por outra, sem copiar pixels da tela. A instância selecionada é respeitada; se a renderização falhar, a Mesa avisa e não usa uma captura da tela como alternativa. Imagens anexadas ao prompt seguem o mesmo caminho: vão ao provedor e ficam na sessão. A Mesa reduz cada anexo a no máximo 1568 px por lado já no anexo (PNG mantém transparência, JPEG mantém o tipo) e depois aplica os limites de envio (8 MB por anexo, 28 MB somando os anexos; GIF não é re-codificado para não perder animação).

Erros e diagnósticos ficam em `.runtime/desk.log` (JSON por linha, `{ts, level, area, msg, ...campos}`, com rotação para `desk.log.1` acima de 256 KB; formato em `src/log-entry.mjs`): exceções do processo principal, `stderr` do motor, encerramentos de processos e erros do renderer chegam lá, sem conteúdo de sessão, material nem credencial. O "Ver o log" do Sobre abre a versão em texto (`desk-legivel.log`, montada na hora a partir dos dois arquivos). Se a interface ficar presa em "O tutor está pensando…" sem stream ativo por mais de um minuto, o ping de saúde destrava sozinho e avisa com um toast.

O snapshot do GeoGebra por matéria não fica mais em `desk.json`: a mesa grava `.runtime/ggb/<matéria>.b64` e o `desk.json` continua pequeno.

Não há sincronização com serviço próprio, telemetria do aplicativo, edição de PDFs ou captura contínua. A voz pode ser usada através de ditado do macOS; não há um novo sistema de voz embutido.

## Desenvolvimento

Requer Node 22.18.0+. No Mac do autor o vault e o tutor já existentes são detectados. Em outro computador, veja [`SETUP.md`](SETUP.md).

```sh
npm ci
npm run setup
npm run doctor
npm start
npm test
node tests/ui-smoke.mjs
npm run install-app
```

**Rodada rápida.** O `npm test` tem portão com cache: `build:bend` + `test:proof`
+ `test:parity` só rodam quando muda o conteúdo que entra neles — `core/**`, os
artefatos gerados, os verificadores de paridade (com os hosts que eles importam)
e o `package.json` —, não a cada edição de host
(`MESA_GATE_CACHE=0 npm test` força a rodada inteira; o portão de release,
`npm run verify:bend`, nunca usa cache). Os E2E sobem o Electron, então rodam em
paralelo: `npm run hunts` (2 por vez; `npm run hunts fila`, `--jobs 4`,
`--filter <cenário>`), e `node tests/ui-smoke.mjs` segue sendo a rodada completa.

`npm test` roda antes o `npm run check` (sintaxe de todos os `.cjs`/`.mjs` da raiz, `src/` e `tests/`), o `build:bend`, o `test:proof` (as leis do núcleo) e o `test:parity`. O `test:parity` roda cada `tests/*-parity.mjs` — a lógica antiga de cada área contra o núcleo Bend, Node puro e sem Electron; a lista vem da varredura, então um verificador novo entra sozinho.

`tests/helpers.mjs` concentra o boot dos smokes de UI (runtime temporário pré-escrito, `fake-opencode`, lançamento do Electron, espera de toast/busy e o teardown). Qualquer falha de assert copia o runtime do teste (desk.json, sessões, `desk.log`, `ggb-bridge.json`, `ggb/`) e um print por janela aberta para `tests/artifacts/<data>-<bloco>/` antes de falhar; no sucesso os temporários são apagados como antes. O smoke aceita `FAKE_OPENCODE_CHAOS` (modos combináveis por vírgula): `stream-abort` (o `serve` cai no meio do stream), `desk-error` (evento de erro no meio do stream) e `stall` (o turno trava e o Parar destrava) — o smoke de UI tem um bloco CHAOS que verifica a recuperação de cada um. `npm run test:ui:x3` roda o smoke três vezes seguidas e para no primeiro fracasso. `npm run test:coverage` liga a cobertura nativa do `node --test`. `npm run test:app` é opt-in: faz o sanity dos arquivos-chave do bundle instalado e roda o mesmo smoke apontando `DESK_ELECTRON_BIN` para o executável dele; sem bundle, sai com "instale primeiro: npm run install-app", e com bundle mais velho que o código, avisa e pede `npm run install-app`.

Os smokes de UI (e qualquer `launchDesk`) sobem o Electron em **modo de teste** (`DESK_TEST=1`, definido em `tests/electron-env.mjs`): janela `show: false`, sem ícone na Dock do macOS e sem instância única. A suíte roda com o app aberto e o Mac em uso, sem roubo de foco nem janela piscando; fora dos testes nada muda.

Automação não abre o cofre real (#571): com `DESK_TEST=1` ou um marcador de agente (`SUMMA_AGENT`, `CLAUDECODE`, `OPENCODE`, `AI_AGENT`), se o runtime ou o `userData` cair em `~/Library/Application Support/Mesa de Estudos` (ou equivalente), se o cofre for `~/Documents/Obsidian Vault` (ou estiver dentro dele) ou se uma matéria apontar para lá, o `main.cjs` recusa o boot antes de descobrir matérias, ler o `config.json` ou abrir a janela, e mostra o caminho recebido com `~`. Valores falsos (`0/false/no/off/vazio`) não ligam o sinal. Sem config e sem `LEARNING_VAULT`, o seed recusa em vez de usar o cofre do HOME. Scripts de agente setam `SUMMA_AGENT=1`, um `LEARNING_DESK_RUNTIME` temporário e um `LEARNING_VAULT` temporário.

O código do renderer fica em `desk/src/` (`state`, `chat`, `pdf`, `ggb`, `main`); `renderer.mjs` é só o ponto de entrada que importa os módulos.

Desde a #125, os módulos de área ficam em subpastas como `src/chat/`,
`src/composer/`, `src/pdf/`, `src/settings/` e `src/tutor/`. `npm run dev`
abre o renderer com HMR pelo electron-vite; `npm run build` gera
`out/renderer` e `npm run preview` abre esse build. `npm start` continua
abrindo o fonte, sem build; main e preload continuam CommonJS do fonte.
`npm run typecheck` cobre o JS da raiz e de `src/` (fora `src/generated/`)
com `checkJs` e `strictNullChecks`, tolerando só a dívida por arquivo de
`scripts/strict-null-debt.json`, que só pode encolher.

Variáveis de desenvolvimento: `LEARNING_VAULT`, `LEARNING_DESK_RUNTIME`, `LEARNING_DESK_OPENCODE` e `SUMMA_AGENT`. As matérias vêm do vault (`Courses/*/_state.md`) e/ou da lista em Configurações (pasta de PDFs, com ou sem `_state.md`). A troca de aba troca fontes e contexto; cada matéria preserva suas páginas, rascunho e sessão.

## Modelo, esforço e matérias

Conectar inicia/retoma o motor escolhido para a matéria ativa, usando as credenciais que já existirem. Não assume a sessão de um terminal aberto. Os seletores Modelo e Esforço são habilitados após conectar; os modelos vêm do catálogo do motor e os esforços vêm das capacidades de cada modelo. Alterações usam os comandos oficiais do motor e podem atualizar suas preferências, conforme o comportamento normal dele. Modelos sem visão não habilitam o botão de conferência visual.

As abas no topo mostram Cálculo I, Matemática Discreta, Física I e as outras pastas de curso configuradas. A biblioteca combina Sources e source_roots sem duplicar o mesmo arquivo. Contexto e registros próprios de cada matéria são mantidos na área da mesa; as fontes originais continuam somente leitura. Trocas são bloqueadas durante uma resposta.

A ajuda Como usar explica a calculadora numérica local. Ela não usa o modelo, não consome tokens e não realiza álgebra simbólica.
