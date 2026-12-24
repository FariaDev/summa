# Instalação da Summa

Instruções para um agente (ou para você) deixar a Summa rodando num computador novo, inclusive Windows.

A Summa é um app Electron local: dois leitores de PDF, calculadora e tutor na mesma janela. O Xournal++ continua separado. Não precisa do vault Obsidian original.

## Requisitos

1. Node **22.18.0 ou mais novo** para instalar a partir do código (`npm ci`, `npm run setup`, `npm start`). O app em si e o servidor MCP do tutor rodam no Node embutido do Electron (`ELECTRON_RUN_AS_NODE`); a versão instalada no sistema não é usada em tempo de estudo.
2. Uma pasta com os PDFs da matéria (enunciados, formulário, o que for).
3. **OpenCode 2.4.6** (a Summa baixa e instala na primeira abertura, com integridade conferida). Sem o OpenCode, a primeira abertura oferece instalá-lo.
Não peça Homebrew nem o vault Obsidian de outra pessoa.

## Passos

No diretório `desk/`:

```sh
npm ci
npm run setup
npm run doctor
npm start
```

`npm run setup` instala as dependências se faltarem, **detecta** o OpenCode sem instalá-lo nem executá-lo, compila a integração visual no macOS e copia um `TUTOR.md` / `LEARNER.md` mínimos para `desk/.runtime/starter`. O OpenCode é instalado pela própria Summa na primeira abertura: baixa o pacote fixado 2.4.6 do npm, confere a integridade SRI e guarda a cópia verificada em `<runtime>/opencode/<versão>/bin` (no clone, `desk/.runtime/opencode/<versão>/bin`), sem mexer no OpenCode que você já tem nem no PATH. O **Pronto** mostra o comando de login com o caminho desse binário quando o tutor não está ligado. Sessões Pi antigas continuam abrindo, só para leitura.

### GeoGebra offline (opcional)

A aba GeoGebra usa a versão da web por padrão e precisa de internet. O `setup` pergunta se você quer baixar o pacote oficial do GeoGebra (Math Apps Bundle 5.4.932.1: ~32 MB de download, ~116 MB em `desk/.runtime/geogebra/`, fora do git) para usar a aba e a ferramenta do tutor sem rede. É uma escolha sua: o pacote é do GeoGebra, sob a [licença não comercial](https://www.geogebra.org/license) deles (pessoal e intransferível), e a Summa não o distribui; o download vai direto de geogebra.org, com versão e hash conferidos. Sem terminal ou sem resposta, o `setup` pula.

```sh
npm run setup -- --geogebra      # baixa sem perguntar (você aceita a licença)
npm run setup -- --no-geogebra   # nunca pergunta
npm run geogebra:offline         # só esse passo, depois
npm run geogebra:offline -- --remove
```

Reabra a Summa depois de baixar. Com o pacote, o GeoGebra não faz nenhum pedido de rede.

`npm run doctor` confere o programa do tutor, políticas `TUTOR.md`/`LEARNER.md`, fontes das matérias, extensão visual (quando aplicável) e escrita do runtime. Corrija qualquer linha marcada com `✗` antes de estudar; antes da primeira abertura, as linhas marcadas com `…` são esperadas e somem depois de abrir o app e criar a matéria.

Na primeira abertura (sem configuração), a Summa abre um assistente em tela cheia, um passo por vez, sem diálogo:

1. **Boas-vindas**: idioma da Summa (Português/English), tema (Sistema, Claro ou Escuro) e cor de destaque (Grafite ou Violeta). O botão é **Começar**.
2. **Como funciona**: passeio em quatro quadros; **Pular a explicação** vai direto ao nome.
3. **Nome**: campo **Nome da matéria** (com exemplos como Cálculo I). O botão só libera com nome digitado.
4. **PDFs**: **Solte PDFs ou uma pasta aqui**, ou clique para escolher a pasta; o título é "Onde estão os PDFs de …?" e subpastas contam. A Summa só aponta para a pasta; não copia nem altera os arquivos.
5. **Tutor** (opcional): **Chamar o tutor** liga o OpenCode; sem tutor, **Pular por agora** segue. Para entrar com ChatGPT, Grok ou outro serviço, o passo lista as contas (**Entrar** ou **Usar uma chave de API**) e a conta fica no OpenCode, não na Summa; quem preferir o terminal encontra o comando de login (`<binário> auth login`, com o caminho do binário) no **Pronto**, quando o tutor não está ligado. Sem o OpenCode, o passo oferece instalá-lo.
6. **Abas**: "O que você vai usar?" (Caderno, GeoGebra, Livros e Livre marcados por padrão; dá para mudar depois em Configurações).
7. **Pronto**: resumo de nome, PDFs, pasta das notas, tutor e idioma, o programa do **Conferir** e **Mais opções** recolhido. **Criar a matéria** cria a matéria e a Summa vai para ela, já com a caixa de mensagem liberada.

A pasta das notas sugerida (a subpasta `Summa` de Documentos do sistema, inclusive quando redirecionada pelo OneDrive no Windows ou localizada como `Documentos` no Linux) aparece no Pronto e pode ser trocada em **Trocar a pasta**; se já existir um cofre do Obsidian com `Courses/`, ele aparece como **Usar o cofre do Obsidian**, nunca como padrão. A pasta só é criada e gravada como `vaultPath` no `config.json` deste computador quando você clica em **Criar a matéria**. No topo, **Estudar sem matéria** abre a aba Livre sem criar matéria.

Depois disso, **Configurações** (⌘ ,) altera pastas, nomes das matérias e o caminho do programa do tutor.

Em **Configurações → Aparência** e **Configurações → Tutor**, escolha o que aparece na tela. Encerrar por hoje também controla o "onde parei" da coluna do tutor; lista/questão e rascunho `.xopp` são controlados juntos.

**Leitores** permite um ou dois leitores, nomes, termos de preferência do PDF inicial e o nome do botão do segundo leitor. **Aparência** oferece tema Sistema, Claro ou Escuro e a cor de destaque; tema e cor valem na hora. Com dois leitores, o Formulário recolhido vira uma faixa que o reabre; a conversa à parte abre pelo menu do cabeçalho do tutor.

Para personalizar rótulos dos PDFs, PDF que abre primeiro ou um só leitor, edite o bloco `desk` do `config.json`. Contrato completo em [`../docs/agents/customizar.md`](../docs/agents/customizar.md) e exemplo em [`config.example.json`](config.example.json). Não mude os defaults em `config.cjs`.

## Windows

PDFs, calculadora e a sessão com o tutor funcionam. **Conferir Xournal++** captura a janela do Xournal++ (botão, Ctrl+Shift+C ou menu Estudar) com o PowerShell do próprio sistema, sem nada instalado. Capturas coladas com Ctrl+V também viram anexo. Precisa do Xournal++ aberto e com a janela restaurada.

### Instalar

Baixe `Summa-Setup-X.Y.Z.exe` na [página de versões](https://github.com/FariaDev/summa/releases/latest) e abra o arquivo. Não precisa de administrador, Node nem terminal. Como o instalador ainda não tem certificado de assinatura, o Windows pode avisar na primeira vez: clique em **Mais informações** e **Executar assim mesmo**. Depois disso, o botão **Atualizar** da Summa cuida das versões novas.

Quem já instalou pelo clone pode abrir o `.exe` por cima. As sessões continuam em `desk\.runtime`, então **não apague a pasta do clone**.

### A partir do código (para quem desenvolve)

1. Microsoft Visual C++ Redistributable x64: o Electron não baixa sem ele; se faltar, o `npm run setup` avisa com o link ([vc_redist.x64.exe](https://aka.ms/vs/17/release/vc_redist.x64.exe)).
2. Node **22.18.0** ou mais novo para o setup a partir do código; o app e o MCP rodam no Node do Electron.
3. No diretório `desk/`: `npm ci`, `npm run setup`, `npm start`.
4. Xournal++ é opcional. Se instalado, indique o `xournalpp.exe` em **Configurações**. A Summa procura em `C:\Program Files\Xournal++\bin` e `%LOCALAPPDATA%\Programs\Xournal++\bin`, e o campo fica visível mesmo sem caminho (para configurar).
5. No Windows, `npm run install-app` instala por usuário em `%LOCALAPPDATA%\Programs\Summa` (sem admin e sem mexer no PATH), cria o atalho do menu Iniciar com o ícone e o AppUserModelId da Summa e registra a desinstalação em "Aplicativos instalados". O `Summa.app` continua sendo o bundle de macOS.

### Checklist de teste manual (máquina Windows real)

- [ ] Abrir com `npm start` sem configuração: ver o assistente em tela cheia (Boas-vindas → Como funciona → Nome → PDFs → Tutor → Abas → Pronto), criar a primeira matéria com nome + pasta (ou soltando PDFs) e conferir que a Summa vai para ela.
- [ ] Ícone da Summa na janela e na barra de tarefas; fixar na barra, fechar e reabrir pelo botão fixado (inclusive em uma pasta com espaços no caminho).
- [ ] Matérias/PDFs: abrir, busca com contagem, zoom/scroll, minimizar o leitor, girar 90° (a orientação volta ao reabrir).
- [ ] Calculadora (expressões e histórico).
- [ ] Conectar o tutor (OpenCode).
- [ ] Anexos: colar (Ctrl+V), arrastar para a sessão e câmera do leitor; enviar com imagem.
- [ ] GeoGebra: aba e "Captura para o tutor".
- [ ] Atalhos Ctrl (Ctrl+Enter envia, Ctrl+F busca, Ctrl+, Configurações) e ajuda com Ctrl em vez de ⌘.
- [ ] Tema auto/claro/escuro; **Encerrar por hoje**; exportar sessão.
- [ ] Conferir Xournal++: botão, Ctrl+Shift+C, menu Estudar e ajuda presentes; com o Xournal++ aberto, a captura anexa a janela dele (minimizada pede para restaurar; fechada pede para abrir).
- [ ] **Atualizar e rollback**: com rede, `npm run update` aplica a versão nova e reabre a Summa; simule falha (corte a rede no meio do `npm ci`) e confira o rollback no `desk.log` (a versão anterior sobe de novo); sem rede, nada pendura (as verificações têm prazo).

## macOS

### Instalador DMG

Baixe `Summa-X.Y.Z.dmg` (Apple Silicon) na [página de versões](https://github.com/FariaDev/summa/releases/latest), abra a imagem e arraste **Summa** para **Aplicativos**. Não precisa de Node, npm nem clone.

O app ainda não é notarizado pela Apple: a primeira abertura pode mostrar **“Summa Not Opened”**. Clique em **Concluído**, abra **Ajustes do Sistema → Privacidade e Segurança** e, na seção **Segurança**, clique em **Abrir Mesmo Assim** (Open Anyway). Confirme a abertura no aviso seguinte e autentique-se como administrador se solicitado.

Depois disso, **Sobre → Atualizar e reiniciar** cuida das versões novas. Em uma instalação nova pelo DMG, os dados do app ficam em `~/Library/Application Support/Mesa de Estudos` e não são apagados ao mover o app para o Lixo. Os PDFs ficam na pasta escolhida para a matéria. Quem migra do clone pode continuar usando `desk/.runtime` dele: **não apague o clone sem fazer backup**.

### A partir do código (opcional)

```sh
npm run install-app
```

Monta `Summa.app` ao lado de `desk/`, ou atualiza o que já existe, inclusive o Electron dele. Não cria um instalador.

### Gravação de Tela

Na primeira vez que você usa **Conferir**, a Summa pede a permissão pelo
helper do macOS. Autorize em **Ajustes → Privacidade e Segurança → Gravação
de Tela** se o sistema orientar; até autorizar, o app mostra a orientação
em vez de capturar outra janela (#123).

O macOS lembra a permissão de **Gravação de Tela** pela identidade de assinatura do app. Sem um certificado, o `install-app` assina ad-hoc e cada atualização vira "outro" app para o sistema, então a permissão é pedida de novo.

Para não repetir, crie o certificado uma vez:

1. **Acesso às Chaves** → menu **Acesso às Chaves** → **Assistente de Certificado…** → **Criar um Certificado…**
2. Nome `Summa`; tipo de identidade **Raiz autoassinada**; tipo de certificado **Assinatura de Código**. Criar.
3. Rode `npm run install-app` de novo: o script detecta o certificado e assina com ele.

Com Xcode, um certificado **Apple Development** também serve. `security find-identity -v -p codesigning` lista o que existe; `MESA_SIGN_IDENTITY="Nome" npm run install-app` escolhe um específico.

Sem certificado a Summa funciona igual: basta reconceder a permissão em Ajustes do Sistema → Privacidade e Segurança → Gravação de Tela depois de cada atualização.

## Se o tutor não conectar

- Rode `npm run doctor` e `npm run setup` de novo; os dois dizem qual programa do tutor foi achado.
- O OpenCode usa o executável já instalado ou a cópia da Summa (em `<runtime>/opencode/<versão>/bin`).
- A primeira conexão e **Configurações → Tutor** permitem entrar no serviço (ChatGPT, Grok ou outro por navegador ou chave de API); a conta fica no OpenCode, não no `config.json`.
- Sem o OpenCode, o passo Tutor da primeira abertura oferece instalá-lo.

## Atualizar a Summa (por clique ou terminal)

- **Pelo app:** Configurações → Sobre → **Procurar atualização** / **Atualizar e reiniciar**. O app fecha, aplica e reabre sozinho; se algo falhar, a versão anterior volta e o motivo fica em `.runtime/desk.log` (acesse pelo "Ver o log" no Sobre).
- **Pelo terminal:** `npm run update` (mesma transação). `npm run update -- --versao X.Y.Z` só vale em instalação por **zip** (sem clone git); em clone, o update segue a branch de desenvolvimento.

**Veio de uma versão com o app Conversa?** A Conversa (`chat/`) foi aposentada na #50 e o estudo avulso agora fica na aba **Livre** da Summa. A atualização não apaga nem altera uma pasta `chat/` que já esteja no seu disco; se não a usa mais, apague-a à mão. Num clone git, o `git pull` tira os arquivos rastreados dela e deixa o que o git ignora (`chat/node_modules`, `chat/.runtime`). Sessões antigas que vieram de um bilhete da Conversa continuam abrindo, só sem o bloco `[Da Conversa]`.

## Linux (AppImage x86_64)

Baixe `Summa-X.Y.Z-x86_64.AppImage` nos assets da [Release](https://github.com/FariaDev/summa/releases/latest),
guarde em uma pasta sua (por exemplo `~/Applications`) e execute:

```sh
chmod +x ~/Applications/Summa-*.AppImage
~/Applications/Summa-*.AppImage
```

Não precisa de Node nem npm. Ao abrir, a Summa cria/atualiza a entrada do menu e o
ícone em `~/.local/share` (respeita `XDG_DATA_HOME`). Não mova o arquivo depois
sem abri-lo novamente para atualizar o atalho. Os estudos ficam fora do AppImage,
na pasta de dados do usuário. O Sobre baixa e confere a atualização assinada e
substitui o mesmo arquivo; a pasta precisa ser gravável, sem sudo.

No Ubuntu 22.04+, instale `libfuse2` (ou `libfuse2t64` nas versões recentes).
Se FUSE não estiver disponível, abra com
`~/Applications/Summa-X.Y.Z-x86_64.AppImage --appimage-extract-and-run`.
