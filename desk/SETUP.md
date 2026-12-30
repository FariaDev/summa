# Instalação da Summa

Instruções para um agente (ou para você) deixar a Summa rodando num computador novo, inclusive Windows.

A Summa é um app local, feito com Tauri 2: dois leitores de PDF, calculadora e tutor na mesma janela. O Xournal++ continua separado. Não precisa do vault Obsidian original.

## Requisitos

Para usar, baixe o instalador (abaixo, por sistema). Não precisa de Node, npm nem terminal. Você só precisa de uma pasta com os PDFs da matéria (enunciados, formulário, o que for). O tutor usa o **OpenCode 2.4.6**, que a Summa baixa e instala no passo Tutor, com a integridade conferida, sem mexer no OpenCode que você já tem.

Não peça Homebrew nem o vault Obsidian de outra pessoa.

## A partir do código (para quem desenvolve)

Precisa de Node 22.18.0 ou mais novo, Rust estável e os [pré-requisitos do Tauri](https://v2.tauri.app/start/prerequisites/) do seu sistema.

<!-- O lugar do app novo neste repositório ainda não foi decidido: troque só a linha do cd. -->

```sh
cd <pasta-do-app>    # a que tem o package.json e a pasta src-tauri
npm ci
npm run tauri dev    # abre o app em desenvolvimento
npm run tauri build  # gera o app e os instaladores
npm test
npm run check
```

## Primeira abertura

Sem configuração, a Summa abre um assistente em tela cheia. No alto dá para escolher o idioma (Português ou English), e o botão é **Começar**. São cinco passos:

1. **Matéria**: **Nome da matéria**, com figura e cor.
2. **PDFs**: escolha a pasta ou solte os PDFs na janela; subpastas contam. A Summa só aponta para os arquivos, não copia nem altera.
3. **Tutor**: **Modelos grátis** (pede uma chave de uma conta no OpenCode; não cobram, mas o site pode pedir cartão), **ChatGPT**, **Grok**, **Outro serviço** ou **Seguir sem tutor**. A conta fica no OpenCode, não na Summa.
4. **Escrita**: **Xournal++**, **Outro programa** (macOS e Windows), **No papel** ou **Decidir depois**. No Mac, aqui ela pede a permissão de Gravação de Tela.
5. **Pronto**: o resumo de PDFs, tutor, escrita e pasta das notas. A matéria só é criada em **Criar a matéria**. Um cofre do Obsidian aparece como opção, nunca como padrão.

**Estudar sem matéria** abre a aba Livre sem criar matéria.

Depois disso, **Configurações** (⌘, no Mac, Ctrl+, no Windows e no Linux) altera matérias e pastas, aparência, tutor, os **PDFs** (um ou dois leitores, nomes e PDF inicial) e o programa de escrita.

Para personalizar pelo `config.json`, veja [`../docs/agents/customizar.md`](../docs/agents/customizar.md) e [`config.example.json`](config.example.json).

Quem vem da Summa 1.5.3 não precisa fazer nada: na primeira abertura, a Summa nova copia a configuração e os estudos, sem alterar os originais. Feche a versão antiga antes.

## GeoGebra offline (opcional)

A aba GeoGebra usa a versão da web e precisa de internet. Para usar sem rede, rode o executável da Summa pelo terminal com `--geogebra-offline`: ele pergunta antes de baixar o pacote oficial de geogebra.org, com versão e hash conferidos. O pacote é do GeoGebra, sob a [licença não comercial](https://www.geogebra.org/license) deles, e a Summa não o distribui. `--geogebra-offline --remove` apaga o pacote.

## Windows

### Instalar

Baixe `Summa-Setup-X.Y.Z.exe` na [página de versões](https://github.com/FariaDev/summa/releases) e abra o arquivo. Não precisa de administrador. Se faltar o Microsoft Edge WebView2, o instalador baixa. Como ele ainda não tem certificado de assinatura, o Windows pode avisar na primeira vez: clique em **Mais informações** e **Executar assim mesmo**.

O Xournal++ é opcional. Se ele não for encontrado, indique o `xournalpp.exe` em **Configurações → Escrita à mão**. O **Conferir** (Ctrl+Shift+C) captura a janela do programa de escrita, que precisa estar aberto e não minimizado.

## macOS

### Instalador DMG

Baixe `Summa-X.Y.Z.dmg` (Apple Silicon) na [página de versões](https://github.com/FariaDev/summa/releases), abra a imagem e arraste **Summa** para **Aplicativos**.

O app ainda não é notarizado pela Apple: a primeira abertura pode mostrar **“O Item Summa Não Foi Aberto”**. Clique em **OK**, abra **Ajustes do Sistema → Privacidade e Segurança** e, na seção **Segurança**, clique em **Abrir Mesmo Assim** (Open Anyway). Confirme a abertura no aviso seguinte e autentique-se como administrador se solicitado.

### Gravação de Tela

O **Conferir** precisa da permissão em **Ajustes do Sistema → Privacidade e Segurança → Gravação de Tela**. A Summa captura só a janela do programa de escrita, e só quando você usa o Conferir. Depois de permitir, reabra a Summa. Sem certificado da Apple, o macOS pode pedir a permissão de novo depois de uma atualização.

## Se o tutor não conectar

- Abra **Configurações → Tutor** e entre de novo no serviço (ChatGPT, Grok ou outro, por navegador ou chave de API). A conta fica no OpenCode, não no `config.json`.
- Sem o OpenCode, o passo Tutor da primeira abertura oferece instalá-lo.
- Se continuar, use **Relatar um problema** em **Configurações → Sobre**.

## Atualizar a Summa

**Configurações → Sobre → Procurar atualização** e **Atualizar e reiniciar**. O app fecha e reabre na versão nova.

## Linux (AppImage x86_64)

No Ubuntu 22.04 ou mais novo, instale antes o `libfuse2` (ou `libfuse2t64` nas versões recentes). Baixe `Summa-X.Y.Z-x86_64.AppImage` nos arquivos da [Release](https://github.com/FariaDev/summa/releases), guarde em `~/Applications` e execute no terminal:

```sh
chmod +x ~/Applications/Summa-*.AppImage
~/Applications/Summa-*.AppImage
```

Não precisa de Node nem npm. Ao abrir, a Summa cria a entrada do menu e o ícone;
se mover o arquivo, abra-o de novo para atualizar o atalho. Se o FUSE não estiver disponível, abra com
`~/Applications/Summa-X.Y.Z-x86_64.AppImage --appimage-extract-and-run`.
Os estudos ficam fora do AppImage, na pasta de dados do usuário. A atualização
substitui o mesmo arquivo, então a pasta precisa ser gravável, sem sudo.

O Conferir chega ao Linux com o Ambitus, a versão do Xournal++ feita para a Summa,
em breve. Até lá, use a Foto do celular ou anexe um print pelo botão +.
