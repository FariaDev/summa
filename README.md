<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/release-assets/v1.5.0/banner-readme-escuro.png">
    <img src="docs/release-assets/v1.5.0/banner-readme-claro.png" alt="Summa: a integral a pincel ao lado do nome, o lema Solvitur ambulando e a janela do app" width="960">
  </picture>
</p>

<p align="center"><b>Português</b> · <a href="README.en.md">English</a></p>

# Summa

Estude com seus PDFs e um tutor que lê o que você escreve. A Summa é um app local para macOS, Windows e Linux: a lista e o formulário ficam abertos lado a lado, o tutor cita a página do seu material, e a resolução continua à mão no [Xournal++](https://xournalpp.github.io/), no Ambitus (a versão dele feita para a Summa), noutro programa de escrita ou no papel. A Summa não tem canvas de tinta e nunca altera os seus PDFs.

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

Baixe o instalador no [site](https://fariadev.github.io/summa/) ou na [página de versões](https://github.com/FariaDev/summa/releases), na versão 2 mais recente. Não precisa de Node, npm nem terminal.

- **macOS** (Apple Silicon): abra `Summa-X.Y.Z.dmg` e arraste **Summa** para **Aplicativos**.
- **Windows**: abra `Summa-Setup-X.Y.Z.exe`. Não precisa de administrador. Se faltar o Microsoft Edge WebView2, o instalador baixa.
- **Linux** (x86_64): veja [Linux (AppImage)](#linux-appimage).

Depois, as atualizações chegam assinadas em **Configurações → Sobre → Atualizar e reiniciar**.

### Primeira abertura

O instalador ainda não é assinado (Windows) nem notarizado (macOS), então o sistema avisa uma vez, na primeira abertura. É o aviso padrão para apps sem certificado, não um defeito.

**macOS** (aviso “Summa Not Opened” ou “não é possível verificar o desenvolvedor”):

1. Abra a Summa pelo Launchpad ou por Aplicativos. Quando o aviso aparecer, clique em **Concluído**.
2. Vá a **Ajustes do Sistema → Privacidade e Segurança**, role até a seção **Segurança** e clique em **Abrir Mesmo Assim**.
3. Confirme e, se pedido, digite a senha do Mac.

Até o macOS 14, também funciona clicar com o botão direito em **Summa** e escolher **Abrir**.

**Windows** (tela azul “O Windows protegeu o computador”, do SmartScreen): clique em **Mais informações** e em **Executar assim mesmo**.

Na primeira abertura, a Summa abre em tela cheia e passa por cinco passos, um por vez: **Matéria** (nome, figura e cor), **PDFs** (a pasta ou PDFs soltos na janela; subpastas contam), **Tutor** (modelos grátis do OpenCode, ChatGPT, Grok, outro serviço ou **Seguir sem tutor**), **Escrita** (Xournal++, outro programa, papel ou **Decidir depois**) e **Pronto**, que reúne o resumo e a pasta das notas (um cofre do Obsidian aparece como opção, nunca como padrão). A matéria só é criada em **Criar a matéria**, no último passo. Você também pode clicar em **Estudar sem matéria** para abrir a aba Livre sem criá-la. A conta do serviço fica no OpenCode, não na Summa.

No Mac, o **Conferir** precisa da permissão de **Gravação de Tela** (**Ajustes do Sistema → Privacidade e Segurança**). A Summa captura só a janela do programa de escrita, e só quando você usa o Conferir. Depois de permitir, reabra a Summa.

### Linux (AppImage)

Os passos são no terminal, num computador x86_64. No Ubuntu 22.04 ou mais novo, instale antes o `libfuse2` (ou `libfuse2t64` nas versões recentes). Baixe `Summa-X.Y.Z-x86_64.AppImage` para a pasta `~/Applications` e execute:

```sh
chmod +x ~/Applications/Summa-*.AppImage
~/Applications/Summa-*.AppImage
```

Ao abrir, a Summa cria a entrada do menu e o ícone; se mover o arquivo, abra-o de novo para atualizar o atalho. Sem FUSE, abra com `--appimage-extract-and-run`. Os estudos ficam fora do AppImage, na pasta de dados do usuário. A atualização pelo Sobre substitui o mesmo arquivo, então a pasta precisa ser gravável, sem sudo. No Linux, o Conferir funciona só com o [Ambitus](https://github.com/FariaDev/ambitus).

## O que tem

**No dia a dia**

- **Dois leitores de PDF** independentes, com busca, sumário e favoritos. O tutor cita “Arquivo.pdf, p. N” e o clique abre a página.
- **Tutor** que aponta onde está o erro e cita o seu material. Peça uma dica, o próximo passo ou a resolução inteira; ele só guarda a resposta no simulado, no quiz e nos exercícios de livro.
- **Conferir:** captura a janela do programa de escrita e manda ao tutor; com o Ambitus, vai a página aberta. **Foto do celular:** um QR code abre uma página na mesma rede, e as fotos entram na ordem de envio. Imagens anexadas podem ser giradas, recortadas e realçadas antes de enviar.
- **Vai junto:** a linha embaixo da caixa mostra o que segue com a mensagem (a página aberta de cada leitor e os anexos), com o modelo do tutor ao lado. Mensagens escritas enquanto o tutor responde entram numa fila.
- **Sessões** por matéria, numa lista com busca; **conversa à parte** para uma pergunta separada, **tela inteira** e **modo mini** (o tutor numa janela pequena, sempre por cima do Xournal++).
- **Figuras, gráficos e atividades interativas** na sessão, que funcionam offline. GeoGebra quando precisar, com pacote offline opcional, e calculadora numérica.

**Para estudar ao longo da semana**

- **Livros:** a estante guarda livros e papers (inclusive do arXiv, por link ou número). A leitura revela a página por passos, o tutor do livro só lê até onde você leu, os exercícios têm dicas e a resposta do livro só abre depois da primeira tentativa. Um teste rápido antes de seguir e a prova do capítulo mandam os erros para o Caderno. **Ler como texto** mostra a página como texto corrido, com figuras e fórmulas recortadas do PDF.
- **Caderno:** o que você guardou volta no **Revisar hoje**; as notas são editáveis no lugar.
- **Plano** de estudo, com tarefas ligadas a uma página de PDF, e **Anotações** por matéria.
- **Estatísticas:** tempo e blocos de estudo, o Caderno no período e as tentativas do Conferir por exercício.
- **PDF pelo tutor:** lista, apostila, resumo, simulado e formulário, com prévia em A4 e revisão antes de salvar.
- **Aba Livre** para estudo avulso, sem criar matéria; **Criar matéria** leva a sessão e os PDFs para uma aba nova.

**E também:** **Buscar** (⌘K / Ctrl+K), **Guia da Summa** (⌘/ / Ctrl+/), Acessibilidade nas Configurações, interface e tutor em **português ou inglês**, tema claro ou escuro e cores de destaque.

**Não entra:** canvas de tinta, edição de PDF, telemetria, conta na nuvem. A chave dos modelos grátis do OpenCode Zen, quando usada, fica cifrada no cofre do sistema.

## Tutor e modelos

A Summa usa o **OpenCode** como programa do tutor e baixa a própria cópia na primeira abertura, se não houver uma instalada. Os modelos grátis do OpenCode Zen não cobram pelo uso, mas pedem uma conta no OpenCode, e o site pode pedir cartão. ChatGPT, Grok, OpenCode Go e outros serviços entram com a conta que você já tem, em **Configurações → Tutor**. A versão usada é o **OpenCode 2.4.6**. O passo a passo de cada um está no [site](https://fariadev.github.io/summa/#conectar).

Para responder, o tutor lê as páginas de que precisa e manda esse trecho ao modelo escolhido. Os PDFs, as sessões e o Caderno ficam no seu computador.

## A partir do código

Precisa de Node **22.18.0+** e Rust estável. Os demais requisitos, os comandos e os testes estão em [`desk/SETUP.md`](desk/SETUP.md), que também serve para um agente configurar o computador.

## Atualizar

**Configurações → Sobre → Atualizar e reiniciar**. O que mudou em cada versão fica nas [Releases](https://github.com/FariaDev/summa/releases) e no [CHANGELOG](CHANGELOG.md).

Quem clonou o repositório antigo (`mesa-de-estudos`) precisa reinstalar uma vez pela Summa; o aviso está na release 1.3.0 de lá.

## Configurações

**Configurações** (⌘, / Ctrl+,): matérias e pastas, leitores (um ou dois, nomes e PDF inicial), recursos visíveis, aparência, acessibilidade, o programa do Conferir e a leitura da escrita à mão do Ambitus. Para personalizar com um agente: [`docs/agents/customizar.md`](docs/agents/customizar.md) e [`desk/config.example.json`](desk/config.example.json).

## Problemas

**Relatar um problema** (em **Configurações → Sobre** ou em **Buscar**) monta um relatório limpo, sem chaves, sessões, nomes de matéria nem de PDF, com um prompt pronto para um agente e a issue já preenchida no repositório público [`FariaDev/summa`](https://github.com/FariaDev/summa), para você revisar antes de enviar.

## Desenvolvimento

O app é feito com Tauri 2; como montar e testar está em [`desk/SETUP.md`](desk/SETUP.md). O site fica em `site/`. Portões e regras: [`AGENTS.md`](AGENTS.md).

As capturas e o banner deste README saem de scripts, com material inventado: [`docs/release-assets/v1.5.0/LEIA.md`](docs/release-assets/v1.5.0/LEIA.md).

## Créditos

- **Lucas Faria**, autor

Licença [GPL-3.0-only](LICENSE) a partir da versão 1.5.0; as anteriores seguem sob a MIT. Componentes de terceiros e suas licenças: [NOTICE.md](NOTICE.md).
