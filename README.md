# Branch `evidencias` — capturas de PR (#901)

Branch órfão só para as capturas que as PRs linkam no corpo. Nada aqui vai
para a árvore do `main` (o CI barra arquivo novo em `evidencias/` no main),
e este branch nunca é mesclado.

- Capturas novas moram em `evidencias/<pr-ou-tema>/<arquivo>.png` e são
  linkadas por `https://raw.githubusercontent.com/FariaDev/summa/<sha-de-40-hex>/evidencias/<pr-ou-tema>/<arquivo>.png`.
- Os arquivos na raiz são anteriores à #901 e seguem válidos pelos SHAs
  antigos que os corpos das PRs já linkam.
- O fluxo para commitar sem trocar de branch na worktree do main está em
  `docs/agents/portoes.md` (seção “Evidência visual”) no `main`.
