<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/release-assets/v1.5.0/banner-readme-escuro.png">
    <img src="docs/release-assets/v1.5.0/banner-readme-claro.png" alt="Summa: a integral a pincel ao lado do nome, o lema Solvitur ambulando e a janela do app" width="960">
  </picture>
</p>

<p align="center"><b>Português</b> · <a href="README.en.md">English</a></p>

# Summa

Estude com seus PDFs e um tutor que lê o que você escreve. A Summa é um app gratuito, de código aberto e local para macOS, Windows e Linux: o tutor cita a página do seu material, e você resolve à mão no [Xournal++](https://xournalpp.github.io/), no [Ambitus](https://github.com/FariaDev/ambitus) (a versão dele feita para a Summa, ainda em alfa), em outro programa de escrita ou no papel. A Summa não tem canvas de tinta e nunca altera os seus PDFs.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/release-assets/v1.5.0/app-escuro-pt.png">
    <img src="docs/release-assets/v1.5.0/app-claro-pt.png" alt="A Summa com a lista de derivadas e o formulário abertos lado a lado e o tutor à direita, apontando o termo errado da derivada" width="1200">
  </picture>
</p>

## Instalar

Baixe a versão 2 mais recente no [site](https://fariadev.github.io/summa/) ou na [página de versões](https://github.com/FariaDev/summa/releases). Não precisa de Node nem npm; no macOS e no Windows, também não precisa de terminal.

- **macOS** (Apple Silicon): abra `Summa-X.Y.Z.dmg` e arraste **Summa** para **Aplicativos**.
- **Windows**: abra `Summa-Setup-X.Y.Z.exe` (não precisa de administrador; se faltar o Microsoft Edge WebView2, o instalador baixa).
- **Linux** (x86_64): veja [Linux (AppImage)](#linux-appimage).

### Primeira abertura

O instalador ainda não tem a assinatura da Apple nem da Microsoft, então o sistema mostra um aviso na primeira abertura. É normal para apps sem essa assinatura.

**macOS** (aviso **O Item Summa Não Foi Aberto**):

1. Abra a Summa por **Aplicativos** ou pelo Launchpad e clique em **OK**.
2. Vá em **Ajustes do Sistema → Privacidade e Segurança**, role até **Segurança** e clique em **Abrir Mesmo Assim**.
3. Confirme e, se pedido, digite a senha do Mac.

Até o macOS 14, também funciona clicar com o botão direito em **Summa** e escolher **Abrir**.

**Windows** (tela azul “O Windows protegeu o computador”, do SmartScreen): clique em **Mais informações** e em **Executar assim mesmo**.

Na primeira abertura, a Summa passa por cinco passos, um por vez: **Matéria**, **PDFs** (pasta com subpastas ou arquivos soltos), **Tutor** (modelos grátis do OpenCode, outro serviço ou **Seguir sem tutor**), **Escrita** (Xournal++, outro programa no macOS e no Windows, papel ou **Decidir depois**) e **Pronto**, com a pasta das notas (um cofre do Obsidian aparece só como opção, nunca como padrão). A matéria só é criada em **Criar a matéria**; **Estudar sem matéria** abre a aba Livre. A conta do serviço fica no OpenCode, não na Summa.

No Mac, o **Conferir** precisa da permissão de **Gravação de Tela** (**Ajustes do Sistema → Privacidade e Segurança**). A Summa captura só a janela do programa de escrita, e só quando você usa o Conferir. Depois de permitir, reabra a Summa.

### Linux (AppImage)

Requer computador x86_64 e terminal. Instale o FUSE (`sudo apt install libfuse2` no Ubuntu 22.04; `sudo apt install libfuse2t64` no 24.04 em diante), baixe `Summa-X.Y.Z-x86_64.AppImage` e execute (troque `~/Downloads` se o navegador salvou em outra pasta, como `~/Transferências`):

```sh
mkdir -p ~/Applications
mv ~/Downloads/Summa-*-x86_64.AppImage ~/Applications/
chmod +x ~/Applications/Summa-*-x86_64.AppImage
~/Applications/Summa-*-x86_64.AppImage
```

Ao abrir, a Summa cria o atalho e o ícone no menu (se mover o arquivo depois, abra de novo para atualizar). Sem FUSE, rode com `--appimage-extract-and-run`. Seus estudos ficam fora do AppImage, na pasta de dados do usuário, e a atualização substitui o mesmo arquivo, então a pasta precisa aceitar escrita sem `sudo`. No Linux, o Conferir funciona só com o [Ambitus](https://github.com/FariaDev/ambitus) (ainda em alfa).

### Atualizar

Depois de instalar, atualize em **Configurações → Sobre → Atualizar e reiniciar**. Mesmo sem a assinatura da Apple ou da Microsoft no instalador, a Summa confere cada atualização antes de instalar. O que mudou em cada versão está nas [Releases](https://github.com/FariaDev/summa/releases) e no [CHANGELOG](CHANGELOG.md).

## O que tem

**No dia a dia**

- **Dois leitores de PDF** independentes, com busca, sumário e favoritos. O tutor cita “Arquivo.pdf, p. N”, e clicar abre a página.
- **Tutor** que aponta onde está o erro. Peça uma dica, o próximo passo ou a resolução inteira; ele só guarda a resposta no simulado, no quiz e nos exercícios de livro.
- **Conferir** manda ao tutor a janela do programa de escrita (ou a página aberta, no Ambitus). **Foto do celular** abre uma página por QR code na mesma rede e recebe as fotos em ordem; imagens anexadas podem ser giradas, recortadas e realçadas antes do envio.
- **Vai junto:** a linha embaixo da caixa de mensagem mostra os PDFs abertos e a questão que seguem com a mensagem, com o modelo ao lado; os anexos aparecem na própria caixa. Mensagens escritas enquanto o tutor responde entram na fila.
- **Sessões** por matéria, com busca; **conversa à parte** para uma pergunta separada, **tela inteira** e **modo mini** (o tutor numa janela pequena, sempre por cima do Xournal++).
- **Figuras, gráficos e atividades interativas** offline na sessão, além de GeoGebra e calculadora numérica.

**Para estudar ao longo da semana**

- **Livros:** guarda livros e papers (inclusive do arXiv, por link ou número). A leitura revela a página por passos, o tutor só lê até onde você leu, os exercícios têm dicas e a resposta só abre depois da primeira tentativa. Testes rápidos e provas de capítulo mandam os erros para o Caderno. **Ler como texto** mostra a página como texto corrido, com figuras e fórmulas recortadas do PDF.
- **Caderno:** o que você guardou volta no **Revisar hoje**, e as notas são editáveis no lugar.
- **Plano:** tarefas ligadas a uma página de PDF e **Anotações nos PDFs** por matéria.
- **Estatísticas:** tempo e blocos de estudo, o Caderno no período e tentativas do Conferir por exercício.
- **PDF pelo tutor:** lista, apostila, resumo, simulado e formulário, com prévia em A4 e revisão antes de salvar.
- **Aba Livre:** estudo avulso sem criar matéria; **Criar matéria** leva a sessão e os PDFs para uma aba nova.

**E também:** **Buscar** (⌘K / Ctrl+K), **Guia da Summa** (⌘/ / Ctrl+/) e interface e tutor em **português ou inglês**.

## Tutor e modelos

A Summa usa o **OpenCode 2.4.6** como programa do tutor e baixa a própria cópia quando você escolhe um tutor, se não houver um instalado. Os modelos grátis do OpenCode Zen não cobram, mas pedem uma conta no OpenCode, e o site pode pedir cartão. ChatGPT, Grok, OpenCode Go e outros serviços entram com a conta que você já tem, em **Configurações → Tutor**. O passo a passo está no [site](https://fariadev.github.io/summa/#conectar).

**Privacidade:** seus PDFs, sessões e Caderno ficam no seu computador, sem conta na nuvem e sem telemetria. A chave dos modelos grátis do OpenCode Zen, quando usada, fica cifrada no cofre do sistema. Para responder, o tutor lê as páginas de que precisa e manda esse trecho, a sua mensagem e os anexos ao modelo escolhido.

## Configurações

Em **Configurações** (⌘, / Ctrl+,), você ajusta matérias e pastas, um ou dois leitores (nomes e PDF inicial), recursos visíveis, tema claro ou escuro, cores de destaque, **Leitura e acesso**, o programa do Conferir e **Buscar na escrita à mão**, para o Ambitus. Para personalizar com um agente: [`docs/agents/customizar.md`](docs/agents/customizar.md) e [`desk/config.example.json`](desk/config.example.json).

## Problemas

**Relatar um problema** (em **Configurações → Sobre** ou em **Buscar**) monta um relatório sem chaves, sessões, nomes de matéria nem de PDF, com um prompt pronto para um agente e a issue já preenchida no repositório público [`FariaDev/summa`](https://github.com/FariaDev/summa), para você revisar antes de enviar.

## Desenvolvimento

O app é feito com Tauri 2 e precisa de Node **22.18.0+** e Rust estável para rodar a partir do código. Requisitos, comandos e testes: [`desk/SETUP.md`](desk/SETUP.md) (também serve para um agente configurar o computador). Regras e portões: [`AGENTS.md`](AGENTS.md). O site fica em `site/`, e as capturas e o banner deste README saem de scripts com material inventado ([`docs/release-assets/v1.5.0/LEIA.md`](docs/release-assets/v1.5.0/LEIA.md)).

## Créditos

- **Lucas Faria**, autor

Licença [GPL-3.0-only](LICENSE) a partir da versão 1.5.0; as anteriores seguem sob a MIT. Componentes de terceiros e suas licenças: [NOTICE.md](NOTICE.md).
