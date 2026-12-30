import AppKit
import ApplicationServices
import Foundation

// Clica um botão da janela via Accessibility (AXPress no AXButton real,
// como clicar-menu-ax.swift faz com os itens do menu do SO): o WKWebView
// expõe os botões do renderer na árvore AX depois do toque de foco.
// Uso: clicar-botao-ax.swift <pid> "<titulo parcial do botao>"
// Aceita alternativas separadas por | (mesma regra do clicar-menu-ax).

func atributo(_ elemento: AXUIElement, _ nome: String) -> AnyObject? {
    var valor: AnyObject?
    guard AXUIElementCopyAttributeValue(elemento, nome as CFString, &valor) == .success else { return nil }
    return valor
}

func texto(_ elemento: AXUIElement, _ nome: String) -> String {
    (atributo(elemento, nome) as? String) ?? ""
}

func listaDe(_ elemento: AXUIElement) -> [AXUIElement] {
    var valor: AnyObject?
    guard AXUIElementCopyAttributeValue(elemento, kAXChildrenAttribute as CFString, &valor) == .success,
          let lista = valor as? [AXUIElement] else { return [] }
    return lista
}

func casaTitulo(_ acessivel: String, _ alvo: String) -> Bool {
    alvo.split(separator: "|").contains { trecho in
        acessivel.localizedCaseInsensitiveContains(String(trecho))
    }
}

guard CommandLine.arguments.count > 2, let pid = Int32(CommandLine.arguments[1]) else {
    fputs("uso: clicar-botao-ax.swift <pid> \"<titulo parcial>\"\n", stderr)
    exit(2)
}
let alvo = CommandLine.arguments[2]
_ = NSRunningApplication(processIdentifier: pid)?.activate(options: [.activateAllWindows])
Thread.sleep(forTimeInterval: 0.4)

let app = AXUIElementCreateApplication(pid)
// Toque de foco: sem pedir o elemento focado o WKWebView não monta a
// subárvore web (mesma descoberta do ax-arvore.swift).
var focado: AnyObject?
_ = AXUIElementCopyAttributeValue(app, kAXFocusedUIElementAttribute as CFString, &focado)
Thread.sleep(forTimeInterval: 0.3)

var achado: AXUIElement?
var titulosVistos: [String] = []

func procurar(_ el: AXUIElement, _ prof: Int) {
    guard achado == nil, prof < 40 else { return }
    let papel = texto(el, kAXRoleAttribute)
    let titulo = texto(el, kAXTitleAttribute)
    let descricao = texto(el, kAXDescriptionAttribute)
    if papel == "AXButton" || papel == "AXMenuButton" {
        titulosVistos.append(titulo.isEmpty ? descricao : titulo)
        if casaTitulo(titulo, alvo) || casaTitulo(descricao, alvo) {
            achado = el
            return
        }
    }
    for filho in listaDe(el) {
        procurar(filho, prof + 1)
        guard achado == nil else { return }
    }
}

for janela in listaDe(app) {
    var focadoJanela: AnyObject?
    _ = AXUIElementCopyAttributeValue(janela, kAXFocusedUIElementAttribute as CFString, &focadoJanela)
    Thread.sleep(forTimeInterval: 0.2)
    procurar(janela, 0)
    guard achado == nil else { break }
}

guard let botao = achado else {
    fputs("botao nao achado para '\(alvo)'; botoes vistos: \(titulosVistos.prefix(40).joined(separator: " | "))\n", stderr)
    exit(1)
}
let acao = AXUIElementPerformAction(botao, kAXPressAction as CFString)
if acao != .success {
    fputs("AXPress falhou para '\(alvo)' (erro \(acao.rawValue))\n", stderr)
    exit(1)
}
print("clicado: \(texto(botao, kAXTitleAttribute))")
