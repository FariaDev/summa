import AppKit

// Ativa o app do pid dado (ou todos os Summa) para o WKWebView pintar antes
// da foto: com a janela oculta atrás de outras, o screencapture sai preto.
let pidArg = CommandLine.arguments.count > 1 ? Int32(CommandLine.arguments[1]) : 0
for app in NSWorkspace.shared.runningApplications {
    if pidArg != 0 && app.processIdentifier == pidArg {
        app.activate(options: [.activateAllWindows])
        print("ativado \(app.bundleIdentifier ?? "?") pid=\(app.processIdentifier)")
    }
}
