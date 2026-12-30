// Cobre um retângulo da tela (x y largura altura, do canto de cima) com uma janela opaca, até ser encerrado.
import AppKit
let n = CommandLine.arguments.dropFirst().compactMap { Double($0) }
guard n.count == 4, let tela = NSScreen.screens.first else { fputs("cobrir: esperado x y largura altura\n", stderr); exit(2) }
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let caixa = NSRect(x: n[0], y: tela.frame.height - n[1] - n[3], width: n[2], height: n[3])
let janela = NSWindow(contentRect: caixa, styleMask: .borderless, backing: .buffered, defer: false)
janela.backgroundColor = .gray
janela.isOpaque = true
janela.orderFrontRegardless()
app.run()
