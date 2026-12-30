import AppKit
import ApplicationServices
import Foundation

// Clica um item da barra de menus do SO com mouse real (CGEvent
// down/up no centro do título e depois no centro do item): sob a
// sessão do agente o AXPress do clicar-menu-ax.swift abre o menu mas
// não o sustenta para sondar o AXMenu (medido na prova do atualizador
// local). Uso: clicar-item-menu-real.swift <pid> "<submenu>" "<item>"
// Títulos aceitam alternativas separadas por | (regra do clicar-menu-ax).

func atributo(_ elemento: AXUIElement, _ nome: String) -> AnyObject? {
    var valor: AnyObject?
    guard AXUIElementCopyAttributeValue(elemento, nome as CFString, &valor) == .success else { return nil }
    return valor
}

func tituloDe(_ elemento: AXUIElement) -> String {
    (atributo(elemento, kAXTitleAttribute) as? String) ?? ""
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

func quadroDe(_ elemento: AXUIElement) -> CGRect? {
    guard let valor = atributo(elemento, "AXFrame") else { return nil }
    var frame = CGRect.zero
    guard AXValueGetValue(valor as! AXValue, .cgRect, &frame) else { return nil }
    return frame
}

func centro(_ frame: CGRect) -> CGPoint {
    CGPoint(x: frame.origin.x + frame.width / 2, y: frame.origin.y + frame.height / 2)
}

func postar(_ tipo: CGEventType, _ ponto: CGPoint) {
    let fonte = CGEventSource(stateID: .hidSystemState)
    CGEvent(mouseEventSource: fonte, mouseType: tipo, mouseCursorPosition: ponto, mouseButton: .left)?.post(tap: .cghidEventTap)
}

guard CommandLine.arguments.count > 3, let pid = Int32(CommandLine.arguments[1]) else {
    fputs("uso: clicar-item-menu-real.swift <pid> <submenu> <item>\n", stderr)
    exit(2)
}
let submenuAlvo = CommandLine.arguments[2]
let itemAlvo = CommandLine.arguments[3]

if let alvoApp = NSRunningApplication(processIdentifier: pid) {
    _ = alvoApp.activate(options: [.activateAllWindows])
    for _ in 0..<20 {
        if alvoApp.isActive { break }
        Thread.sleep(forTimeInterval: 0.25)
        _ = alvoApp.activate(options: [.activateAllWindows])
    }
}
Thread.sleep(forTimeInterval: 0.5)

let app = AXUIElementCreateApplication(pid)
guard let barraValor = atributo(app, kAXMenuBarAttribute) else {
    fputs("sem barra de menus (AX nao alcancou o app)\n", stderr)
    exit(1)
}
let barra = barraValor as! AXUIElement
let titulos = listaDe(barra).map(tituloDe)
guard let submenu = listaDe(barra).first(where: { casaTitulo(tituloDe($0), submenuAlvo) }),
      let frameSubmenu = quadroDe(submenu) else {
    fputs("submenu nao achado; titulos: \(titulos.joined(separator: " | "))\n", stderr)
    exit(1)
}

/* Segura o mouse no título (o menu rastreia enquanto o botão está
   apertado), move ao item quando ele aparece e só então solta. */
let pontoSubmenu = centro(frameSubmenu)
postar(.mouseMoved, pontoSubmenu)
Thread.sleep(forTimeInterval: 0.25)
postar(.leftMouseDown, pontoSubmenu)

var itemAchado: AXUIElement?
var tituloItem = ""
for _ in 0..<12 {
    Thread.sleep(forTimeInterval: 0.3)
    guard let menuValor = atributo(submenu, "AXMenu") else { continue }
    let itens = listaDe(menuValor as! AXUIElement)
    if let item = itens.first(where: { casaTitulo(tituloDe($0), itemAlvo) }),
       let frameItem = quadroDe(item) {
        itemAchado = item
        tituloItem = tituloDe(item)
        let pontoItem = centro(frameItem)
        postar(.mouseMoved, pontoItem)
        Thread.sleep(forTimeInterval: 0.35)
        postar(.leftMouseUp, pontoItem)
        break
    }
}
guard itemAchado != nil else {
    postar(.leftMouseUp, pontoSubmenu)
    fputs("menu nao abriu/item nao achado com o mouse segurado no titulo '\(tituloDe(submenu))'\n", stderr)
    exit(1)
}
print("clicado: \(tituloDe(submenu)) > \(tituloItem)")
