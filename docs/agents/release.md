# Publicar uma versão

A Summa 2 se atualiza pelo atualizador do Tauri, que lê `latest.json` na release fixa `atualizador`. A versão antiga (1.5.x) só olha a release marcada como **latest**. Daí as duas regras:

- a **1.5.4 fica latest para sempre**: é ela que sabe instalar a Summa 2;
- **nenhuma 2.x, nem a release `atualizador`, pode ser marcada como latest**. Ao editar uma delas no site do GitHub, deixe "Set as the latest release" desmarcado.

## Chaves

- Atualizador da Summa 2: a pública fica em `app/src-tauri/tauri.updater.conf.json`; a privada e a senha, só com o autor. Enquanto a pública for o marcador, o CI gera instaladores **sem** atualizador e avisa: não publique esses.
- Manifesto que a 1.5.4 confere: a chave de atualização da versão antiga, também só com o autor.

## Cada versão 2.x

1. Aumente a versão em `app/package.json`, `app/src-tauri/tauri.conf.json` e `app/src-tauri/Cargo.toml`, e escreva as Novidades, se houver.
2. Com o `app-testes` verde no commit, rode o workflow `app-instaladores` nele e junte numa pasta o `.dmg`, o `.app.tar.gz`, o `.exe`, o `.AppImage` e o `mesa-estudos-X.Y.Z.zip`.
3. Assine (só o autor). Em `app/`, que gera o `latest.json`:

   ```sh
   read -s TAURI_SIGNING_PRIVATE_KEY_PASSWORD && export TAURI_SIGNING_PRIVATE_KEY_PASSWORD
   node scripts/assinar-atualizador.mjs <pasta> <chave privada do atualizador> "notas"
   ```

   E o manifesto da 1.5.4, que só existe no código antigo:

   ```sh
   git worktree add ../summa-1.5.4 v1.5.4 && cd ../summa-1.5.4/desk && npm ci
   node scripts/sign-native.mts X.Y.Z --dir <pasta> --commit <commit dos instaladores> --private-key <chave de atualização antiga>
   ```

4. Crie a release com os arquivos no mesmo comando:

   ```sh
   gh release create vX.Y.Z --latest=false --notes "…" <pasta>/Summa-X.Y.Z.dmg <pasta>/Summa-X.Y.Z.app.tar.gz \
     <pasta>/Summa-Setup-X.Y.Z.exe <pasta>/Summa-X.Y.Z-x86_64.AppImage <pasta>/mesa-estudos-X.Y.Z.zip \
     <pasta>/mesa-manifest-vX.Y.Z.json <pasta>/mesa-manifest-vX.Y.Z.sig
   ```

5. Ofereça a versão a quem já tem a Summa: `gh release upload atualizador <pasta>/latest.json --clobber`. Na 2.0.0, a release ainda não existe: `gh release create atualizador <pasta>/latest.json --prerelease --latest=false`.
6. Confira que `releases/latest` ainda é a 1.5.4 e que o site oferece a versão nova. O site se remonta a cada release publicada.

Se algo der errado, apague o `latest.json` da release `atualizador`: a oferta some sem mexer no resto.

## Correção na versão antiga

Parta da tag `v1.5.4`, numa branch própria. O processo de publicação dela está em `docs/agents/release.md` nessa tag.
