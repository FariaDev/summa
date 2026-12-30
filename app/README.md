# App da Summa

A Summa 2: Tauri 2, com o núcleo em Rust e a interface em HTML e JavaScript, para macOS, Windows e Linux. Para instalar ou rodar a partir do código, veja [`SETUP.md`](SETUP.md).

| Pasta | O que tem |
| --- | --- |
| `casca.html` | as telas; o bloco do shim é gerado |
| `casca-real/src/` | a interface (tutor, PDF, Caderno, Livros, Quadro, estilos e textos) |
| `casca-real/shim-boot.mjs` e irmãos | a ponte entre a interface e o Rust |
| `src-tauri/` | arquivos, janelas, tutor, cofre de chaves, captura, atualizador e instaladores |
| `scripts/provas-bend/` | as leis do núcleo Bend e as provas delas |
| `tests/`, `testes-fakes/`, `testes-janela/` | testes de Node, serviços falsos e testes com a janela de verdade |
| `scripts/` | geração, conferência, medição, assinatura e publicação |

```sh
npm ci
npm run tauri dev
node --test tests/<nome>.test.mjs      # um arquivo de teste
npm test && npm run check && npm run verify:fidelidade
```

Os scripts `capturar-153-*` e `provar-tauri-*` compararam esta versão com a 1.5.3 durante a reescrita. A 1.5.3 está na tag `v1.5.3`; o histórico da reescrita, com as capturas, em [FariaDev/Experimentos](https://github.com/FariaDev/Experimentos).
