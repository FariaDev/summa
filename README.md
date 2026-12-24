<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/release-assets/v1.5.0/banner-readme-escuro.png">
    <img src="docs/release-assets/v1.5.0/banner-readme-claro.png" alt="Summa: a integral a pincel ao lado do nome, o lema Solvitur ambulando e a janela do app" width="960">
  </picture>
</p>

<p align="center"><b>Português</b> · <a href="README.en.md">English</a></p>

# Summa

Estude com seus PDFs e um tutor que lê o que você escreve. A Summa é um app local (Electron) para macOS, Windows e Linux: a lista e o formulário ficam abertos lado a lado, o tutor cita a página do seu material, e a resolução continua à mão no [Xournal++](https://xournalpp.github.io/), no Ambitus (a versão dele feita para a Summa), noutro programa de escrita ou no papel. A Summa não tem canvas de tinta e nunca altera os seus PDFs.

```
Summa                                   Xournal++, Ambitus ou papel
  lista + formulário (PDF)                escrita à mão
  tutor (OpenCode)                        tentativa
  Livros, Caderno, Plano, calculadora     → Conferir manda a página ao tutor
```

Grátis, código aberto (GPL-3.0), sem conta na nuvem e sem telemetria. O nome é o mesmo nas duas línguas: **Summa**.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/release-assets/v1.5.0/app-escuro-pt.png">
    <img src="docs/release-assets/v1.5.0/app-claro-pt.png" alt="A Summa com a lista de derivadas e o formulário abertos lado a lado e o tutor à direita, apontando o termo errado da derivada" width="1200">
  </picture>
</p>

## Instalar

Baixe o instalador na [página de versões](https://github.com/FariaDev/summa/releases/latest). Não precisa de Node, npm nem terminal.

- **macOS** (Apple Silicon): abra `Summa-X.Y.Z.dmg` e arraste **Summa** para **Aplicativos**.
- **Windows**: abra `Summa-Setup-X.Y.Z.exe`. Não precisa de administrador. Se faltar o Microsoft Visual C++ Redistributable x64, a Summa mostra o link.
- **Linux** (x86_64): veja [Linux (AppImage)](#linux-appimage).

Depois, as atualizações chegam assinadas por **Sobre → Atualizar e reiniciar**.

### Primeira abertura

O instalador ainda não é assinado (Windows) nem notarizado (macOS), então o sistema avisa uma vez, na primeira abertura. É o aviso padrão para apps sem certificado, não um defeito.

**macOS** (aviso “Summa Not Opened” ou “não é possível verificar o desenvolvedor”):

1. Abra a Summa pelo Launchpad ou por Aplicativos. Quando o aviso aparecer, clique em **Concluído**.
2. Vá a **Ajustes do Sistema → Privacidade e Segurança**, role até a seção **Segurança** e clique em **Abrir Mesmo Assim**.
3. Confirme e, se pedido, digite a senha do Mac.

Até o macOS 14, também funciona clicar com o botão direito em **Summa** e escolher **Abrir**.

**Windows** (tela azul “O Windows protegeu o computador”, do SmartScreen): clique em **Mais informações** e em **Executar assim mesmo**.

Na primeira abertura, a Summa abre em tela cheia, um passo por vez: **Boas-vindas** (idioma, tema Sistema/Claro/Escuro e cor de acento), **Como funciona**, **Nome**, **PDFs** (a pasta ou PDFs arrastados para a tela; subpastas contam), **Tutor** (opcional), **Abas** (quais recursos aparecem) e **Pronto**, que mostra a pasta das notas sugerida e deixa trocá-la; um cofre do Obsidian com `Courses/` aparece como opção, nunca como padrão. A matéria só é criada em **Criar a matéria**, no último passo — ou toque em **Estudar sem matéria** no topo para abrir a aba Livre sem criá-la. A conta do provedor (ChatGPT, Grok ou outro) fica no OpenCode, não na Summa.

### Linux (AppImage)

Baixe `Summa-X.Y.Z-x86_64.AppImage`, guarde numa pasta sua (por exemplo `~/Applications`) e execute:

```sh
chmod +x ~/Applications/Summa-*.AppImage
~/Applications/Summa-*.AppImage
```

Ao abrir, a Summa cria ou atualiza a entrada do menu e o ícone em `~/.local/share` (respeita `XDG_DATA_HOME`). Se mover o arquivo, abra-o de novo para atualizar o atalho. Os estudos ficam fora do AppImage, na pasta de dados do usuário. A atualização pelo Sobre substitui o mesmo arquivo, então a pasta precisa ser gravável, sem sudo.

No Ubuntu 22.04+, instale `libfuse2` (ou `libfuse2t64` nas versões recentes). Sem FUSE, abra com `--appimage-extract-and-run`. No Linux, o Conferir funciona com o [Ambitus](https://github.com/FariaDev/ambitus).

## O que tem

**Na mesa**

- **Dois leitores de PDF** independentes, com busca, sumário e favoritos. O tutor cita “Arquivo.pdf, p. N” e o clique abre a página.
- **Tutor** que aponta onde está o erro e cita o seu material. Peça uma dica, o próximo passo ou a resolução inteira; ele só guarda a resposta no simulado, no quiz e nos exercícios de livro.
- **Conferir:** captura a janela do programa de escrita e manda ao tutor; com o Ambitus, vai a página aberta. **Foto do celular:** um QR code abre uma página na mesma rede, e as fotos entram na ordem de envio. Imagens anexadas podem ser giradas, recortadas e realçadas antes de enviar.
- **Vai junto:** a linha embaixo da caixa mostra o que segue com a mensagem (a página aberta de cada leitor, anexos), com o modelo do tutor ao lado. Mensagens escritas enquanto o tutor responde entram numa fila.
- **Sessões** por matéria, numa lista com busca; **chat lateral** para uma pergunta à parte, **tela inteira** e **modo mini** (o tutor numa janela pequena, sempre por cima do Xournal++).
- **Figuras, gráficos e atividades interativas** no chat, que funcionam offline. GeoGebra quando precisar, com pacote offline opcional, e calculadora numérica.

**Para estudar ao longo da semana**

- **Livros:** a estante guarda livros e papers (inclusive do arXiv, por link ou número). A leitura revela a página por passos, o tutor do livro só lê até onde você leu, os exercícios têm dicas e a resposta do livro só abre depois da primeira tentativa. Um teste rápido antes de seguir e a prova do capítulo mandam os erros para o Caderno. **Ler como texto** mostra a página como texto corrido, com figuras e fórmulas recortadas do PDF.
- **Caderno:** o que você guardou volta no **Revisar hoje**; as notas são editáveis no lugar.
- **Plano** de estudo, com tarefas ligadas a uma página de PDF, e **Anotações** por matéria.
- **Estatísticas:** tempo e blocos de estudo, o Caderno no período e as tentativas do Conferir por exercício.
- **PDF pelo tutor:** lista, apostila, resumo, simulado e formulário, com prévia em A4 e revisão antes de salvar.
- **Aba Livre** para estudo avulso, sem criar matéria; **Criar matéria** leva a sessão e os PDFs para uma aba nova.

**E também:** **Buscar ações** (⌘K / Ctrl+K), **Guia da Summa** (⌘/ / Ctrl+/), Acessibilidade nas Configurações, interface e tutor em **português ou inglês**, tema claro ou escuro e duas cores de acento (Grafite e Violeta).

**Não entra:** canvas de tinta, edição de PDF, telemetria, conta na nuvem. A chave dos modelos grátis do OpenCode Zen, quando usada, fica cifrada no cofre do sistema.

## Tutor e modelos

A Summa usa o **OpenCode** como programa do tutor e baixa a própria cópia na primeira abertura, se não houver uma instalada. Os modelos grátis do OpenCode Zen funcionam sem cartão. ChatGPT, Grok, OpenCode Go e outros provedores entram com a conta que você já tem, em **Configurações → Pastas e programas**. O passo a passo de cada um está no [site](https://fariadev.github.io/summa/#conectar).

Para responder, o tutor lê as páginas de que precisa e manda esse trecho ao modelo escolhido, como em qualquer chat de IA. Os PDFs, as sessões e o Caderno ficam numa pasta sua.

## A partir do código

Requisitos:

- Node **22.18.0+**, só para instalar a partir do código. O app e o servidor MCP do tutor rodam no Node embutido do Electron, então estudar não depende do Node do sistema.
- **OpenCode 2.4.6**: a Summa usa a cópia instalada ou baixa a própria, com o pacote fixado.
- macOS, Windows ou Linux. O dia a dia foi testado à mão no macOS.

```sh
cd desk
npm ci
npm run setup
npm run doctor
npm start
```

`npm run doctor` confere o programa do tutor instalado, políticas, fontes, extensão visual (quando houver) e persistência sem abrir o app. `npm run install-app` monta o **Summa.app** no Mac; no Windows, instala por usuário em `%LOCALAPPDATA%\Programs\Summa`, com atalho no menu Iniciar e desinstalação em "Aplicativos instalados".

Quem instala com `npm run install-app` continua usando o `desk/.runtime` do clone (sessões, estado e OpenCode), então não apague nem mova a pasta do clone. Para mudar de lugar, use o backup (**Backup e compartilhar**, ou `desk/scripts/study-backup.mjs`). Pelo **Sobre**, quem roda do clone ou do zip pode trocar para o instalador do sistema com as mesmas pastas de estudo.

Para um agente configurar o computador: [`desk/SETUP.md`](desk/SETUP.md).

## Atualizar

**Sobre → Atualizar e reiniciar**, ou `npm run update` em `desk/`. O `config.json` continua valendo como está. O que mudou em cada versão fica nas [Releases](https://github.com/FariaDev/summa/releases) e no [CHANGELOG](CHANGELOG.md).

Quem clonou o repositório antigo (`mesa-de-estudos`) precisa reinstalar uma vez pela Summa; o aviso está na release 1.3.0 de lá.

## Configurações

**Configurações** (⌘, / Ctrl+,): matérias e pastas, leitores (um ou dois, nomes e PDF inicial), recursos visíveis, aparência, acessibilidade, o programa do Conferir e a leitura da escrita à mão do Ambitus. Para personalizar com um agente: [`docs/agents/customizar.md`](docs/agents/customizar.md) e [`desk/config.example.json`](desk/config.example.json). O uso e os dados locais estão em [`desk/README.md`](desk/README.md).

## Problemas

**Relatar um problema** (no menu da engrenagem, em **Buscar ações** ou no rodapé do Guia) ou `npm run triage` monta um relatório limpo, sem chaves, sessões, nomes de matéria nem de PDF, com um prompt pronto para um agente e a issue já preenchida no repositório público [`FariaDev/summa`](https://github.com/FariaDev/summa), para você revisar antes de enviar. O log do app abre no Sobre.

## Desenvolvimento

Código em `desk/` (app), `core/` (invariantes em Bend, com leis e provas), `site/` (o site) e `visual-check/` (captura no macOS). Portões e regras: [`AGENTS.md`](AGENTS.md).

```sh
cd desk
npm run verify:bend
npm test
npm run ui
```

As capturas e o banner deste README saem de scripts, com material inventado: [`docs/release-assets/v1.5.0/LEIA.md`](docs/release-assets/v1.5.0/LEIA.md).

## Créditos

- **Lucas Faria**, autor

Licença [GPL-3.0-only](LICENSE) a partir da versão 1.5.0; as anteriores seguem sob a MIT. Componentes de terceiros e suas licenças: [NOTICE.md](NOTICE.md).
