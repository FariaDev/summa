# Release e updater

Fluxo de publicação e comportamento real do updater por clique. Vem do
`AGENTS.md`, onde ficava inteiro (#43). Consulte antes de publicar uma versão
ou de mexer em `desk/updater.cjs`, `desk/update-host.cjs` ou
`desk/scripts/update-cli.mjs`. Por que o updater é próprio, e não o
`electron-updater`, está na [ADR 0007](../adr/0007-updater-proprio-assinado.md).

## Release (fluxo do updater por clique)

O updater da Mesa (Sobre → Atualizar e reiniciar) só funciona a partir da
v0.4.0 — a primeira versão que o contém. Desde a #80 ele só aplica release
assinada: a raiz de confiança é um par Ed25519 do autor. A chave **pública**
fica commitada em `desk/update-signing-key.pub` (PEM SPKI); a **privada** mora
fora do repositório, nunca é commitada nem impressa. Enquanto a pública for o
marcador `PLACEHOLDER`, o app recusa toda atualização com o motivo.

A checagem (#598) descobre a versão pelo redirecionamento de
`https://github.com/FariaDev/summa/releases/latest` (`Location` →
`/releases/tag/vX.Y.Z`), sem o limite de 60 pedidos/hora da API. A API fica só
como fonte secundária das notas e dos tamanhos dos assets; falhar nela não
impede ver nem aplicar a versão, que o manifesto assinado confere. Quando o
limite atinge os dois caminhos, o Sobre diz que o GitHub limitou as consultas
e mostra a hora de tentar de novo (`x-ratelimit-reset`), nunca o código HTTP.

O updater confere o manifesto assinado (`mesa-manifest-vX.Y.Z.json` +
`.sig` em base64) com `{version, commit, zipSha256, zipBytes, exeSha256, exeBytes, appImageSha256, appImageBytes, dmgSha256, dmgBytes}`:

- **zip**: baixa o zip **publicado na Release** (`mesa-estudos-X.Y.Z.zip`, bytes
  estáveis, gerado por `git archive` com o `.update-manifest.json` da versão,
  #153), confere `zipBytes` e SHA-256 contra o manifesto e só então aplica;
- **instalador do Windows (#119, ADR 0006)**: na pasta instalada, o app baixa
  `Summa-Setup-X.Y.Z.exe`, confere `exeBytes` e SHA-256 e só então o abre em
  silêncio; não usa Node, npm nem clone;
- **AppImage Linux (ADR 0008)**: baixa `Summa-X.Y.Z-x86_64.AppImage`, confere `appImageBytes`/SHA-256 e troca o arquivo por rename atômico na mesma pasta. Falha antes da troca mantém arquivo e processo anteriores. Abertura seguinte mostra o resultado no Sobre; dados e atalhos são preservados.
- **git/bundle**: confere que `git rev-parse vX.Y.Z^{commit}` é o `commit` do
  manifesto e, depois do pull, exige `HEAD` nesse mesmo commit — branch à
  frente da tag tem código não assinado e é recusada;
- **macOS pelo DMG**: o marcador `release-install.json` identifica a instalação
  em qualquer pasta. Baixa `Summa-X.Y.Z.dmg`, confere `dmgBytes`/SHA-256 e a
  assinatura do manifesto; usa o Electron instalado, sem Node/npm/Git do sistema.
  O helper monta somente leitura e copia para uma pasta temporária no mesmo volume com o app aberto,
  desmonta a imagem, remove quarentena, confere assinatura ad-hoc/versão e só então autoriza fechar.
  Aguarda o PID sair, troca os dois bundles em uma operação atômica e reabre.
  Se for interrompido, `Summa.app` continua sendo a versão anterior ou a nova;
  uma pasta oculta `.Summa.app.update-*` pode sobrar, mas não impede outra tentativa.
  Pasta sem escrita recusa antes do download; dados/config/runtime ficam fora
  do bundle. O resultado é conferido pela versão na próxima abertura;
- todo download tem teto (manifesto 64 KB, assinatura 8 KB, zip 64 MB) e o
  stream é cancelado ao passar dele. Sem manifesto, assinatura inválida ou
  hash/commit diferente, nada é aplicado — o rollback normal continua valendo.

Se uma versão antiga deixou apenas `Summa.app.old` e `Summa.app.new` em
Aplicativos, renomeie `Summa.app.old` para `Summa.app` (somente se estiver ausente),
guarde `Summa.app.new` fora dessa pasta e instale o DMG novo. O atualizador antigo
ainda usa duas renomeações para instalar a primeira versão que contém a correção.

### Uma vez: gerar o par de chaves

Na cópia do repositório, com a árvore limpa:

```sh
cd desk
npm run update:keygen -- --private-key ~/mesa-update-signing.pem
```

- a privada é gravada no caminho informado (fora do repositório, modo 0600);
  **guarde um backup** e nunca a copie para dentro do repositório;
- a pública é escrita em `desk/update-signing-key.pub`; commite esse arquivo e
  publique antes da primeira Release assinada;
- `keygen` recusa sobrescrever chave existente sem `--force` — trocar a chave
  obriga todo mundo a reinstalar, então não use `--force` por engano;
- instalações por zip anteriores à versão que conhece `.pub` não recebem o
  arquivo pelo updater antigo. Por isso `desk/updater-signature.cjs` leva uma
  cópia da chave, usada quando o arquivo falta. **Trocar a chave pede trocar as
  duas**; um teste compara.

### Cada release `vX.Y.Z`

1. tag `vX.Y.Z` no próprio `FariaDev/summa` (a chave pública já tem de estar
   commitada nela). Até a #130 as versões saíam como snapshot no repositório
   público `FariaDev/mesa-de-estudos`; esse fluxo saiu de uso;
2. monte e assine os assets, numa cópia **completa** do repositório (clone raso não
   enxerga a versão anterior e o `sign` recusa). O `sign` roda antes o ensaio
   `npm run update:rehearsal`: o updater da versão publicada anterior aplica o zip
   candidato, e a assinatura é recusada se faltar arquivo, se um dado do usuário
   mudar ou se a instalação ficar sem chave válida (a 1.0.2 não copiava `.pub`, e
   só o código novo era testado). `npm run update:rehearsal -- vX.Y.Z --abrir`
   também instala as dependências e abre a Mesa atualizada. O ensaio só cobre a
   instalação por zip; **no macOS, ensaie à parte o caminho do `.app`**: monte em
   pasta temporária um bundle da versão anterior, com `HOME` temporário, e use o
   `update-check` e o `update-apply`, conferindo que o Electron acompanhou. **No
   Windows, dispare o workflow `Ensaio no Windows`** depois de publicar: ele atualiza
   uma 1.0.2 de verdade num runner e abre a Mesa. Nenhum teste percorre a interface
   lá ainda (#108). **No macOS e no Linux, dispare o workflow
   `Ensaio no macOS e no Linux`**: ele instala o DMG/AppImage da versão anterior
   num runner (`macos-latest`; `ubuntu-26.04`, #812), deixa o updater dela
   baixar, conferir e trocar
   pela release nova e confere versão, marcador e reabertura. No macOS o runner
   não tem assinatura Developer ID nem notarização (o DMG publicado é ad-hoc):
   o ensaio prova baixar, verificar, trocar e reabrir, mas não a primeira
   abertura de app baixado da internet (quarentena/Gatekeeper) — nada ali
   desliga o Gatekeeper; o detalhe está no cabeçalho do workflow e de
   `desk/scripts/update-native-rehearsal.mts`;

   Antes de assinar, baixe o instalador que o workflow `Instalador do Windows` gerou
   e provou a partir da tag (artefato `instalador-windows`):

   ```sh
   gh run download -R FariaDev/summa --name instalador-windows --dir ../instalador-vX.Y.Z <id da execução da tag>
   cd desk
   npm run installer:macos -- --out ../instalador-vX.Y.Z
   npm run update:sign -- vX.Y.Z --private-key ~/mesa-update-signing.pem --out ../release-vX.Y.Z \
     --exe ../instalador-vX.Y.Z/Summa-Setup-X.Y.Z.exe \
     --appimage ../appimage-vX.Y.Z/Summa-X.Y.Z-x86_64.AppImage \
     --dmg ../instalador-vX.Y.Z/Summa-X.Y.Z.dmg
   npm run update:release:verify -- vX.Y.Z --dir ../release-vX.Y.Z
   ```

   Baixe também o artefato `appimage-linux` do workflow **Instalador do Linux**, gerado da mesma tag e aberto sob xvfb. Build local em Linux x86_64: `APPIMAGETOOL=/caminho/appimagetool npm run appimage:linux -- --out ../appimage-vX.Y.Z`.

   O `sign` lê o `package.json` de dentro das imagens e recusa produto/versão
   diferentes da tag (e `commit` diferente, quando embutido). O AppImage exige
   `unsquashfs` do squashfs-tools no PATH (também disponível por Homebrew);
   o DMG exige `hdiutil` no macOS. Nenhum executável da imagem é iniciado.
   O `sign` recusa se a pública ainda for `PLACEHOLDER` ou se a privada não
   corresponder a ela, e também sem `--exe`, `--appimage` e `--dmg` da mesma versão. Ele gera
   `mesa-estudos-X.Y.Z.zip`, `Summa-Setup-X.Y.Z.exe`, `Summa-X.Y.Z-x86_64.AppImage`, `Summa-X.Y.Z.dmg`,
   `mesa-manifest-vX.Y.Z.json` e `mesa-manifest-vX.Y.Z.sig`;
3. crie a Release e anexe **os seis** assets:

   ```sh
   cd ..
   gh release create vX.Y.Z --notes "…"
   gh release upload vX.Y.Z release-vX.Y.Z/mesa-estudos-X.Y.Z.zip \
     release-vX.Y.Z/Summa-Setup-X.Y.Z.exe \
     release-vX.Y.Z/Summa-X.Y.Z-x86_64.AppImage \
     release-vX.Y.Z/Summa-X.Y.Z.dmg \
     release-vX.Y.Z/mesa-manifest-vX.Y.Z.json release-vX.Y.Z/mesa-manifest-vX.Y.Z.sig
   ```

   O corpo da Release é o "o que mudou" mostrado no app. Reenvio usa
   `--clobber`, mas o manifesto tem de ser reassinado se o zip mudar.

**Antes do passo 1, confira a versão testada do OpenCode.** A Mesa instala e
usa o binário fixado em `desk/src/tested-versions.json` (chave `opencode`);
subir essa versão é trocar o número na tabela e rodar os portões com a tabela
que vai sair (`npm test`, `npm run ui` e, no macOS, `npm run test:packaged`,
que monta o `.app` numa pasta temporária).

Quem prefere terminal (ou recuperação) usa `npm run update` em `desk/`:
checa, aplica (git/bundle/zip), roda `npm ci` só se o lock mudou, re-sincroniza
o bundle no macOS e reabre. Comportamento real, por modo:

- **zip** (instalação sem git): baixa o zip **assinado da Release**, confere
  `zipBytes`/SHA-256 contra o manifesto e valida a versão dentro do zip ANTES
  de copiar; substitui só o que o manifesto da instalação gerencia
  (`desk/.update-manifest.json`) — órfão gerenciado sai, arquivo local fica.
  Instalação antiga sem o manifesto não apaga nada na primeira atualização:
  os órfãos ficam como código morto (#153); o zip publicado já leva o manifesto.
  `--versao X.Y.Z` seleciona versão aqui — por ser pedido explícito, ignora a
  trava anti-rollback (que recusa anunciada <= instalada) com aviso no log.
- **Instalação antiga com `chat/` no disco** (#50): o updater nunca apaga nem
  toca a pasta, em nenhum modo. No zip, `chat/` nunca esteve na lista gerenciada
  e uma entrada de manifesto que aponte para lá é recusada com aviso no log
  (`tests/updateflow.test.mjs`). No git, o avanço da branch remove os arquivos
  rastreados de `chat/`, mas o que o git ignora (`chat/node_modules`,
  `chat/.runtime`, sessões) fica onde está; quem quiser a pasta de volta usa a
  tag local `conversa-final`.
- **git/bundle** (clone): confere o commit da tag `vX.Y.Z` contra o manifesto
  assinado e avança o clone só até esse commit com `git merge --ff-only`
  (commits do `main` depois da tag não entram; clone já à frente da tag é
  recusado); `--versao` não seleciona versão (recusado com
  explicação) e a versão final é lida do `package.json` (divergência da tag
  anunciada é aviso no log, nunca "vX no lugar").
- Clone com **trabalho local** (arquivo rastreado modificado) é recusado antes
  de qualquer mutação — commit/stash e rode de novo. Nada é destruído, e o
  Sobre explica com palavras que nada foi atualizado (com a contagem de
  arquivos e o convite a tentar de novo ou instalar pelo zip da Release).
- **Origem no Sobre (#109)**: o app instalado mostra de onde se atualiza, lida
  do mesmo `install-source.json` (ou da raiz com `.git`) que o updater usa. Zip
  sem clone é "Release oficial"; bundle ligado a clone/worktree é "Pasta de
  desenvolvimento" com o caminho em `~`; pasta que sumiu ou não é clone é
  "Origem indisponível" e a faixa diz que não dá para verificar — nunca
  "Atualizada". Rodando do código (`npm start`), o Sobre fica como antes.
- **Windows pelo `.exe` (#119, ADR 0006)**: o instalador troca a pasta inteira
  depois de a Summa fechar. Se ela não fechar em 120 s, a versão anterior fica e
  reabre; o Sobre mostra o resultado na abertura seguinte.
- **Zip/código → app nativo (#187)**: no Sobre, a ação **Instalar a versão para…**
  é independente do update por zip/git. Aparece só com origem disponível do
  Summa e formato compatível: Windows/Linux x64, macOS arm64 (DMG gerado no
  `macos-latest`). Usa a versão anunciada em cache se mais nova, senão a instalada;
  sem asset nativo no manifesto assinado, recusa antes de gravar os caminhos.
  Antes de abrir o app novo, salva `runtimePath` efetivamente em uso e `vaultPath`
  na mesma config, preservando extras; não copia nem move estudos. O override
  `LEARNING_DESK_RUNTIME` não vira caminho persistente. **Mantenha a pasta antiga**
  enquanto o runtime morar nela. Linux instala em `~/Applications/Summa-x86_64.AppImage`;
  macOS em `/Applications/Summa.app`; destinos existentes são recusados.
  No Windows, `/S /UPDATE` também faz a primeira instalação e reabre o app;
  a troca libera a instância antes de abrir Setup e aceita saída 0 se o sinal
  de prontidão já tiver sido apagado pelo instalador. Falha mantém o app de
  origem aberto. Ensaie separadamente oferta/cancelamento, asset ausente,
  primeira instalação e abertura com o runtime antigo em cada OS.
- **1.5.4 → Summa 2 (app nativo)**: a 2 copia os estudos na primeira abertura, então
  só abre depois de a antiga sair. Quem espera é um processo à parte
  (`src/native-next.mts`: `sh` no Linux, PowerShell no Windows; no macOS, o
  `macos-dmg-worker.cjs`), sem prazo para a cópia. Se a 2 sair com erro antes de
  avisar que abriu, ele devolve a antiga e a reabre; se nessa tentativa a 2 criou a
  pasta `Summa Nativo`, ela vira `Summa Nativo (tentativa …)`, porque a 2 nunca copia
  de novo por cima. No macOS isso só vale para o `open` que falha: um app que abre e
  fecha não é percebido. Linux e macOS guardam `Summa 1.5.4 (anterior)` ao lado; no
  Windows a antiga fica no disco e `native-app.json`, no runtime, a faz abrir a 2
  (`SUMMA_NO_REDIRECT=1` desliga). `applyUpdate` recusa qualquer 2.x em zip e clone.
  A 2 avisa que abriu gravando o arquivo de `SUMMA_APPIMAGE_READY_FILE` (Linux) ou
  `SUMMA_READY_FILE` (Windows). A cada abertura a antiga anota em
  `runtime-em-uso.json`, ao lado do `config.json`, onde estão os estudos, para a 2
  achar os de um zip que nunca salvou a configuração.
  **Ensaio:** Actions → `Ensaio da passagem para a Summa 2`, com o número de uma
  execução dos instaladores do Experimentos. Ele instala as versões reais no
  Windows, Linux e macOS, com chave descartável e servidor local, e faz também os
  casos ruins (internet, disco cheio, fechar no meio, pasta grande); rode-o quando
  mudar qualquer lado da passagem e com os instaladores que vão ser publicados. As fotos saem no log, em base64 (`FOTO`).
- **Windows por clone (#181, só para quem desenvolve)**: `npm run install-app` copia o Electron e o
  mesmo payload do `.app` para `%LOCALAPPDATA%\Programs\Summa`
  (`resources\app`). O `install-source.json` no payload deixa o updater em modo
  bundle: ele atualiza o clone até a tag assinada e re-roda o `install-app`, que
  repõe o payload e o Electron (#103); a Mesa reabre pelo `electron.exe` da
  instalação. Atalho do menu Iniciar e chave de desinstalação são preservados;
  o `uninstall.ps1` do payload apaga só a pasta, o atalho e a chave — dados do
  aluno em `%APPDATA%\Mesa de Estudos` ficam (ADR 0005).

Falhou = rollback automático: instantâneo dos arquivos gerenciados (nunca da
raiz toda), `git reset --hard` para a cabeça anterior (só com o clone limpo)
e `npm ci` de recuperação quando as dependências foram mexidas; a versão
antiga reabre com o motivo em `.runtime/desk.log`. Se a própria recuperação
falhar, o **backup é preservado** (caminho no log) e o Sobre mostra
"recuperação incompleta". A atualização tem lock compartilhado entre
Sobre/CLI e handshake do worker (o app só fecha depois de o
worker confirmar que subiu; sem Node do sistema, aborta com o app de pé).

## Release ponte (1.3.0, #21)

As instalações 1.1.0/1.2.0 buscam atualização no `mesa-de-estudos`; o modo zip não
confere `commit`, só versão, bytes e SHA-256. A 1.3.0 sai assinada nos dois
repositórios, nesta ordem:

1. no `FariaDev/summa`: tag `v1.3.0`, `update:sign` e release com os três assets do
   fluxo acima (zip, manifesto e `.sig`). Sem tag anterior no Summa, o ensaio do
   `sign` usa a 1.2.0 assinada do `mesa-de-estudos` como a instalação anterior;
2. publique a **mesma** tríade numa release `v1.3.0` do `mesa-de-estudos` — não
   reassine, o manifesto é o mesmo:

   ```sh
   gh release create v1.3.0 -R FariaDev/mesa-de-estudos --target main --notes "…"
   gh release upload v1.3.0 -R FariaDev/mesa-de-estudos release-v1.3.0/mesa-estudos-1.3.0.zip \
     release-v1.3.0/mesa-manifest-v1.3.0.json release-v1.3.0/mesa-manifest-v1.3.0.sig
   ```

   O corpo da release do `mesa-de-estudos` diz que quem instalou por clone reinstala
   a partir do Summa: o clone antigo não recebe as tags novas;
3. só depois arquive o `mesa-de-estudos`, com o README apontando para o Summa.

## Novidades da versão

Depois de atualizar, a Mesa abre uma janela com as novidades (`desk/src/release-notes.mjs`,
pintada por `desk/src/release-notes-ui.mjs`; reabre em ⚙ → Novidades). Antes de publicar uma
versão com novidade, acrescente a entrada em `RELEASE_NOTES` com o número **exato** do
`desk/package.json` e os textos em `pt-BR.json` e `en.json`. Versão sem entrada não abre janela.
A entrada `1.1.0` é a mudança do Pi para o OpenCode: a release que a publica precisa ser a 1.1.0.
