# Tentativa do caminho com driver (Etapa A.2) — resultado negativo provado

Ordem de preferência da tarefa: driver real primeiro. Esta é a tentativa
real, com saídas literais, antes de cair para o harness black-box.

## O que foi tentado

1. Instalar o binário pela trava de build pesado (como manda `REGRAS.md`):

   ```sh
   uptime            # load 3.09 3.16 3.24 (começar só com carga < 7: ok)
   df -h .           # 26 Gi livres antes (acima do piso de 25 Gi; parei de
                     # pesar se caísse abaixo — não caiu)
   export CARGO_TARGET_DIR=$HOME/Library/Caches/summa-nativo/target-tauri
   ./comum/pesado.sh cargo install tauri-driver --version '^2'
   ```

   Saída (resumo literal): baixou `tauri-driver v2.2.0`, compilou em 2,75 s
   (dependências já no `CARGO_TARGET_DIR` compartilhado), instalou
   `~/.cargo/bin/tauri-driver`, exit 0. Custo de disco: nenhum visível
   (`df` depois: os mesmos 26 Gi livres). A trava foi liberada ao fim.

2. Rodar o driver instalado, de três jeitos (macOS 27.2.1, arm64):

   ```console
   $ tauri-driver --version
   tauri-driver is not supported on this platform        (exit 1)

   $ tauri-driver --help
   tauri-driver is not supported on this platform        (exit 1)

   $ tauri-driver --port 4444
   tauri-driver is not supported on this platform        (morre na hora;
                                                          nenhum servidor sobe)
   ```

3. Ler a fonte do stub no registry do cargo
   (`tauri-driver-2.2.0/src/main.rs`), para não declarar o bloqueio sem
   causa:

   ```rust
   #[cfg(any(target_os = "linux", windows))]
   mod cli;
   #[cfg(any(target_os = "linux", windows))]
   mod server;
   #[cfg(any(target_os = "linux", windows))]
   mod webdriver;

   #[cfg(not(any(target_os = "linux", windows)))]
   fn main() {
     println!("tauri-driver is not supported on this platform");
     std::process::exit(1);
   }
   ```

   Ou seja: o `tauri-driver` 2.2.0 simplesmente não tem servidor WebDriver
   para macOS — só Linux (WebKitGTK) e Windows (WebView2). Nenhuma
   combinação de feature do build do app muda isso: recompilar a fatia com
   a feature `test` do Tauri foi **não tentado de propósito**, porque o
   binário do driver morre antes de a feature importar. Gastar um build
   release para provar um stub não muda o resultado.

## Caminhos vizinhos considerados (não tentados, com o porquê)

- **`safaridriver`** (existe nesta máquina, Safari 27.2): dirige o Safari,
   não uma sessão WebDriver contra o binário empacotado de um terceiro.
   Amarrar o WKWebView da fatia a ele exigiria webview inspecionável no
   Rust (mudança de app) e sairia do caminho documentado do Tauri; fica como
   porta futura, não como tentativa desta etapa.
- **Árvore de acessibilidade (AX) do macOS**: sondada de verdade contra o
   `.app` release (script Swift com `AXUIElementCopyAttributeValue` sobre o
   pid). A janela aparece, mas o grupo do WKWebView tem **0 filhos** — sem
   `AXWebArea`, nenhum texto do DOM (página atual, contador, chat) é
   legível por fora do processo. Resultado da sonda: `janelas=1`, filho 0
   `AXGroup` com `netos=0`. Por isso os asserts de texto do harness leem o
   espelho que o próprio renderer publica em modo debug (ver `README.md`
   do harness), enquanto eventos e pixels provam a pintura por fora.

## Conclusão

O caminho com driver está **bloqueado na plataforma** (macOS): número
negativo provado com o binário real. O harness entregue é o alternativo
honesto: dirigir o `.app` release empacotado por processo/env/stdout/
stderr/screenshots, com asserts determinísticos sobre o observável.
