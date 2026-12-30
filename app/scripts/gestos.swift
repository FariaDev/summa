import AppKit
import ApplicationServices
import CoreGraphics
import Foundation

// Gestos reais de prova (Etapa B.2): ativa a janela do pid e posta eventos
// CGEvent de mouse/teclado/rolagem em frações da janela, sem tocar a tela
// de ninguém além da janela alvo. O cua-driver não está instalado nesta
// máquina (symlink quebrado para /Applications/CuaDriver.app), então os
// gestos são nativos do macOS. Uso:
//   swift gestos.swift <pid> click <rx> <ry> type <texto> key <return|escape|tab> scroll <rx> <ry> <delta> wait <ms>
guard CommandLine.arguments.count > 2, let pid = Int32(CommandLine.arguments[1]) else {
    fputs("uso: gestos.swift <pid> <op>...\n", stderr)
    exit(2)
}
guard let lista = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
    exit(1)
}
var limites: CGRect?
var melhorId = 0
for janela in lista {
    guard (janela[kCGWindowOwnerPID as String] as? Int32) == pid else { continue }
    let b = janela[kCGWindowBounds as String] as? [String: Any] ?? [:]
    let r = CGRect(x: b["X"] as? Double ?? 0, y: b["Y"] as? Double ?? 0,
                   width: b["Width"] as? Double ?? 0, height: b["Height"] as? Double ?? 0)
    if limites == nil || r.width * r.height > limites!.width * limites!.height {
        limites = r
        melhorId = janela[kCGWindowNumber as String] as? Int ?? 0
    }
}
guard let janela = limites else {
    fputs("gestos: janela do pid \(pid) não achada\n", stderr)
    exit(1)
}
fputs("gestos: janela x=\(janela.minX) y=\(janela.minY) w=\(janela.width) h=\(janela.height)\n", stderr)
// B.11 seleção/tinta: só imprime id + retângulo da maior janela do pid
// (captura por janela sem AppleEvents, negado ao pai desta prova).
if CommandLine.arguments.count > 2 && CommandLine.arguments[2] == "janela" {
    print("\(melhorId) \(Int(janela.minX)) \(Int(janela.minY)) \(Int(janela.width)) \(Int(janela.height))")
    exit(0)
}
_ = NSRunningApplication(processIdentifier: pid)?.activate(options: [.activateAllWindows])
Thread.sleep(forTimeInterval: 0.4)

func ponto(_ rx: Double, _ ry: Double) -> CGPoint {
    CGPoint(x: janela.minX + rx * janela.width, y: janela.minY + ry * janela.height)
}
func postar(_ evento: CGEvent, _ x: Double, _ y: Double) {
    evento.location = ponto(x, y)
    evento.post(tap: .cghidEventTap)
}
// B.10: clique em ponto absoluto da tela (px desde o canto superior
// esquerdo) — alcança a barra de menu do SO, que fica fora da janela.
func postarAbsoluto(_ evento: CGEvent, _ x: Double, _ y: Double) {
    evento.location = CGPoint(x: x, y: y)
    evento.post(tap: .cghidEventTap)
}
// R5MENU (recaptura sem semente B.7): AX da barra de menus para abrir o
// submenu pelo título (alternativas "Estudar|Study"), sem coordenada fixa por
// idioma/tema, e ler os títulos dos itens do AXMenu aberto (prova do validador).
func atributoAX(_ elemento: AXUIElement, _ nome: String) -> AnyObject? {
    var valor: AnyObject?
    guard AXUIElementCopyAttributeValue(elemento, nome as CFString, &valor) == .success else { return nil }
    return valor
}
func tituloAX(_ elemento: AXUIElement) -> String {
    (atributoAX(elemento, kAXTitleAttribute) as? String) ?? ""
}
func listaAX(_ elemento: AXUIElement, _ nome: String = kAXChildrenAttribute) -> [AXUIElement] {
    (atributoAX(elemento, nome) as? [AXUIElement]) ?? []
}
func casaTituloAX(_ acessivel: String, _ alvo: String) -> Bool {
    alvo.split(separator: "|").contains { trecho in
        acessivel.localizedCaseInsensitiveContains(String(trecho))
    }
}
func abrirMenuAX(_ pid: Int32, _ alvoMenu: String) -> [String] {
    if let alvoApp = NSRunningApplication(processIdentifier: pid) {
        for _ in 0..<20 {
            if alvoApp.isActive { break }
            _ = alvoApp.activate(options: [.activateAllWindows])
            Thread.sleep(forTimeInterval: 0.25)
        }
    }
    let appAX = AXUIElementCreateApplication(pid)
    guard let barraValor = atributoAX(appAX, kAXMenuBarAttribute) else {
        fputs("gestos clickmenu: sem barra de menus no pid \(pid)\n", stderr)
        exit(1)
    }
    let barra = barraValor as! AXUIElement
    let submenus = listaAX(barra)
    let titulosBarra = submenus.map(tituloAX)
    guard let submenu = submenus.first(where: { casaTituloAX(tituloAX($0), alvoMenu) }) else {
        fputs("gestos clickmenu: submenu '\(alvoMenu)' nao achado; titulos: \(titulosBarra.joined(separator: " | "))\n", stderr)
        exit(1)
    }
    guard let frameValor = atributoAX(submenu, "AXFrame") else {
        fputs("gestos clickmenu: submenu \(tituloAX(submenu)) sem AXFrame\n", stderr)
        exit(1)
    }
    var frame = CGRect.zero
    AXValueGetValue(frameValor as! AXValue, .cgRect, &frame)
    let centroMenu = CGPoint(x: frame.origin.x + frame.size.width / 2, y: frame.origin.y + frame.size.height / 2)
    let fonteMenu = CGEventSource(stateID: .hidSystemState)
    /* O clique sintético por coordenadas não abre o menu nesta máquina; o
       AXPress no item real do NSMenu (mesmo mecanismo do clicar-menu-ax.swift)
       aciona o menu do sistema. O mouse fica sobre o título antes do AXPress
       porque o rastreamento do menu acompanha a posição. */
    CGEvent(mouseEventSource: fonteMenu, mouseType: .mouseMoved, mouseCursorPosition: centroMenu, mouseButton: .left)?.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.3)
    let abrir = AXUIElementPerformAction(submenu, kAXPressAction as CFString)
    if abrir != .success {
        fputs("gestos clickmenu: AXPress recusado em \(tituloAX(submenu)) (resultado \(abrir.rawValue))\n", stderr)
    }
    var itensTitulos: [String] = []
    for _ in 0..<20 {
        Thread.sleep(forTimeInterval: 0.3)
        /* No macOS atual o NSMenu aberto aparece como filho AXMenu do item
           da barra (`AXChildren`: [AXMenu]); o atributo `AXMenu` devolve
           erro -25212. Tenta o filho primeiro e mantém o atributo como
           fallback para versões antigas. */
        let menusFilhos = listaAX(submenu).filter {
            (atributoAX($0, kAXRoleAttribute) as? String) == "AXMenu"
        }
        if let menu = menusFilhos.first {
            itensTitulos = listaAX(menu).map(tituloAX).filter { !$0.isEmpty }
        } else if let menuValor = atributoAX(submenu, "AXMenu") {
            let menu = menuValor as! AXUIElement
            itensTitulos = listaAX(menu).map(tituloAX).filter { !$0.isEmpty }
        }
        if !itensTitulos.isEmpty { break }
    }
    print("clickmenu titulo=\(tituloAX(submenu)) itens=\(itensTitulos.joined(separator: ","))")
    return itensTitulos
}
// Teclas virtuais ANSI (kVK_ANSI_*): o WKWebView não recebe o texto por
// unicodeString como o Chromium recebia; tecla virtual com flags é o caminho
// que chega (o ⌘⇧N e o Escape funcionam). Só o alfabeto da prova + espaço,
// ponto, vírgula, dois-pontos (Shift+;) e hífen.
var CODIGOS_TECLA: [Character: (UInt16, Bool)] = [
    "a": (0, false), "b": (11, false), "c": (8, false), "d": (2, false),
    "e": (14, false), "f": (3, false), "g": (5, false), "h": (4, false),
    "i": (34, false), "j": (38, false), "k": (40, false), "l": (37, false),
    "m": (46, false), "n": (45, false), "o": (31, false), "p": (35, false),
    "q": (12, false), "r": (15, false), "s": (1, false), "t": (17, false),
    "u": (32, false), "v": (9, false), "w": (13, false), "x": (7, false),
    "y": (16, false), "z": (6, false),
    "0": (29, false), "1": (18, false), "2": (19, false), "3": (20, false),
    "4": (21, false), "5": (23, false), "6": (22, false), "7": (26, false),
    "8": (28, false), "9": (25, false),
    " ": (49, false), ".": (47, false), ",": (43, false), ":": (41, true), "-": (27, false),
]
for letra in "abcdefghijklmnopqrstuvwxyz" {
    if let (codigo, _) = CODIGOS_TECLA[letra] {
        CODIGOS_TECLA[Character(letra.uppercased())] = (codigo, true)
    }
}
func digitarTeclas(_ texto: String) {
    for caractere in texto {
        guard let (codigo, shift) = CODIGOS_TECLA[caractere] else { continue }
        let flags: CGEventFlags = shift ? [.maskShift] : []
        let baixo = CGEvent(keyboardEventSource: nil, virtualKey: codigo, keyDown: true)
        baixo?.flags = flags
        baixo?.post(tap: .cghidEventTap)
        let cima = CGEvent(keyboardEventSource: nil, virtualKey: codigo, keyDown: false)
        cima?.flags = flags
        cima?.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.04)
    }
}

func digitar(_ texto: String) {
    for caractere in texto {
        let baixo = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: true)
        var chars = [UniChar](String(caractere).utf16)
        baixo?.keyboardSetUnicodeString(stringLength: chars.count, unicodeString: &chars)
        baixo?.flags = []
        baixo?.post(tap: .cghidEventTap)
        let cima = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: false)
        cima?.keyboardSetUnicodeString(stringLength: chars.count, unicodeString: &chars)
        cima?.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.03)
    }
}

/* Um atalho postado deixa ⌘/⇧ valendo na sessão: a tecla seguinte, inclusive a
   de quem usa o Mac, viraria atalho (medido em 23/12). Só solta, nunca aperta. */
func soltarModificadores() {
    for tecla: CGKeyCode in [55, 54, 56, 60, 58, 61, 59, 62] {
        let solta = CGEvent(keyboardEventSource: nil, virtualKey: tecla, keyDown: false)
        solta?.type = .flagsChanged
        solta?.flags = []
        solta?.post(tap: .cghidEventTap)
    }
    Thread.sleep(forTimeInterval: 0.05)
}

let args = CommandLine.arguments
var i = 2
while i < args.count {
    switch args[i] {
    case "activate":
        // A partida já ativou o app do pid; esta op só renova o foco
        // entre gestos espaçados (os harnesses a chamam antes de clicar).
        _ = NSRunningApplication(processIdentifier: pid)?.activate(options: [.activateAllWindows])
        Thread.sleep(forTimeInterval: 0.15)
        i += 1
    case "click":
        let rx = Double(args[i + 1])!, ry = Double(args[i + 2])!
        let fonte = CGEventSource(stateID: .hidSystemState)
        postar(CGEvent(mouseEventSource: fonte, mouseType: .mouseMoved, mouseCursorPosition: .zero, mouseButton: .left)!, rx, ry)
        Thread.sleep(forTimeInterval: 0.05)
        postar(CGEvent(mouseEventSource: fonte, mouseType: .leftMouseDown, mouseCursorPosition: .zero, mouseButton: .left)!, rx, ry)
        Thread.sleep(forTimeInterval: 0.08)
        postar(CGEvent(mouseEventSource: fonte, mouseType: .leftMouseUp, mouseCursorPosition: .zero, mouseButton: .left)!, rx, ry)
        i += 3
    case "moveabs":
        // B.11 fatia 4: só move o mouse (revela os botões de um card do
        // sistema no hover, sem clicar).
        let mx = Double(args[i + 1])!, my = Double(args[i + 2])!
        let fonteMove = CGEventSource(stateID: .hidSystemState)
        postarAbsoluto(CGEvent(mouseEventSource: fonteMove, mouseType: .mouseMoved, mouseCursorPosition: .zero, mouseButton: .left)!, mx, my)
        i += 3
    case "clickmenu":
        // Abre o submenu da barra de menus do SO pelo título (AXFrame -> clique
        // real no centro) e imprime os títulos dos itens do AXMenu aberto.
        _ = abrirMenuAX(pid, args[i + 1])
        i += 2
    case "clickabs":
        let ax = Double(args[i + 1])!, ay = Double(args[i + 2])!
        let fonteAbs = CGEventSource(stateID: .hidSystemState)
        postarAbsoluto(CGEvent(mouseEventSource: fonteAbs, mouseType: .mouseMoved, mouseCursorPosition: .zero, mouseButton: .left)!, ax, ay)
        Thread.sleep(forTimeInterval: 0.05)
        postarAbsoluto(CGEvent(mouseEventSource: fonteAbs, mouseType: .leftMouseDown, mouseCursorPosition: .zero, mouseButton: .left)!, ax, ay)
        Thread.sleep(forTimeInterval: 0.08)
        postarAbsoluto(CGEvent(mouseEventSource: fonteAbs, mouseType: .leftMouseUp, mouseCursorPosition: .zero, mouseButton: .left)!, ax, ay)
        i += 3
    // B.11 fatia 15: o drag no mesmo ponto é o clique que sintetiza click
    // completo no WKWebView (pointerup/mouseup/click medidos pela sonda);
    // o `click` direto entrega só pointerdown/mousedown.
    // B.11 fatia 15: drag com reativação imediata antes da sequência. O
    // drag comum espera 0,4 s após ativar no início do gestos; com outras
    // fatias disputando o foco, quem ativou por último fica com os eventos
    // HID e os drags no popover sumiam (diag15: 0/18). O dragativado ativa
    // e já posta a sequência (diag16).
    case "dragativado":
        _ = NSRunningApplication(processIdentifier: pid)?.activate(options: [.activateAllWindows])
        Thread.sleep(forTimeInterval: 0.06)
        let ax1 = Double(args[i + 1])!, ay1 = Double(args[i + 2])!
        let ax2 = Double(args[i + 3])!, ay2 = Double(args[i + 4])!
        let fonteA = CGEventSource(stateID: .hidSystemState)
        postar(CGEvent(mouseEventSource: fonteA, mouseType: .mouseMoved, mouseCursorPosition: .zero, mouseButton: .left)!, ax1, ay1)
        Thread.sleep(forTimeInterval: 0.03)
        postar(CGEvent(mouseEventSource: fonteA, mouseType: .leftMouseDown, mouseCursorPosition: .zero, mouseButton: .left)!, ax1, ay1)
        for passo in 1...12 {
            let fracao = Double(passo) / 12.0
            postar(CGEvent(mouseEventSource: fonteA, mouseType: .leftMouseDragged, mouseCursorPosition: .zero, mouseButton: .left)!,
                   ax1 + (ax2 - ax1) * fracao, ay1 + (ay2 - ay1) * fracao)
            Thread.sleep(forTimeInterval: 0.02)
        }
        postar(CGEvent(mouseEventSource: fonteA, mouseType: .leftMouseUp, mouseCursorPosition: .zero, mouseButton: .left)!, ax2, ay2)
        i += 5
    case "drag":
        let rx1 = Double(args[i + 1])!, ry1 = Double(args[i + 2])!
        let rx2 = Double(args[i + 3])!, ry2 = Double(args[i + 4])!
        let fonteDrag = CGEventSource(stateID: .hidSystemState)
        postar(CGEvent(mouseEventSource: fonteDrag, mouseType: .mouseMoved, mouseCursorPosition: .zero, mouseButton: .left)!, rx1, ry1)
        Thread.sleep(forTimeInterval: 0.05)
        postar(CGEvent(mouseEventSource: fonteDrag, mouseType: .leftMouseDown, mouseCursorPosition: .zero, mouseButton: .left)!, rx1, ry1)
        for passo in 1...12 {
            let fracao = Double(passo) / 12.0
            postar(CGEvent(mouseEventSource: fonteDrag, mouseType: .leftMouseDragged, mouseCursorPosition: .zero, mouseButton: .left)!,
                   rx1 + (rx2 - rx1) * fracao, ry1 + (ry2 - ry1) * fracao)
            Thread.sleep(forTimeInterval: 0.03)
        }
        postar(CGEvent(mouseEventSource: fonteDrag, mouseType: .leftMouseUp, mouseCursorPosition: .zero, mouseButton: .left)!, rx2, ry2)
        i += 5
    case "type":
        digitar(args[i + 1])
        i += 2
    case "typekey":
        digitarTeclas(args[i + 1])
        i += 2
    case "key":
        // down/up (125/126): setas para a lista de completions da folha
        // "Ir para a pasta" do NSOpenPanel (B.11 fatia 7).
        let codigo: CGKeyCode = args[i + 1] == "return" ? 36 : args[i + 1] == "tab" ? 48 : args[i + 1] == "down" ? 125 : args[i + 1] == "up" ? 126 : 53
        CGEvent(keyboardEventSource: nil, virtualKey: codigo, keyDown: true)?.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.05)
        CGEvent(keyboardEventSource: nil, virtualKey: codigo, keyDown: false)?.post(tap: .cghidEventTap)
        i += 2
    case "cmd":
        // Cmd+<virtualKeyCode> (ex.: 43 = vírgula, o ⌘, das Configurações).
        let codigoCmd = CGKeyCode(UInt16(args[i + 1])!)
        let baixoCmd = CGEvent(keyboardEventSource: nil, virtualKey: codigoCmd, keyDown: true)
        baixoCmd?.flags = .maskCommand
        baixoCmd?.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.06)
        let cimaCmd = CGEvent(keyboardEventSource: nil, virtualKey: codigoCmd, keyDown: false)
        cimaCmd?.flags = .maskCommand
        cimaCmd?.post(tap: .cghidEventTap)
        soltarModificadores()
        i += 2
    case "ctrlcmd":
        // Ctrl+Cmd+<virtualKeyCode> (ex.: 3 = F, o ⌃⌘F de tela cheia do SO).
        let codigoCtrlCmd = CGKeyCode(UInt16(args[i + 1])!)
        let baixoCtrlCmd = CGEvent(keyboardEventSource: nil, virtualKey: codigoCtrlCmd, keyDown: true)
        baixoCtrlCmd?.flags = [.maskControl, .maskCommand]
        baixoCtrlCmd?.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.06)
        let cimaCtrlCmd = CGEvent(keyboardEventSource: nil, virtualKey: codigoCtrlCmd, keyDown: false)
        cimaCtrlCmd?.flags = [.maskControl, .maskCommand]
        cimaCtrlCmd?.post(tap: .cghidEventTap)
        soltarModificadores()
        i += 2
    case "cmdshift":
        // Cmd+Shift+<virtualKeyCode> (ex.: 45 = N, o ⌘⇧N das anotações do leitor).
        let codigoCmdShift = CGKeyCode(UInt16(args[i + 1])!)
        let baixoCmdShift = CGEvent(keyboardEventSource: nil, virtualKey: codigoCmdShift, keyDown: true)
        baixoCmdShift?.flags = [.maskCommand, .maskShift]
        baixoCmdShift?.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.06)
        let cimaCmdShift = CGEvent(keyboardEventSource: nil, virtualKey: codigoCmdShift, keyDown: false)
        cimaCmdShift?.flags = [.maskCommand, .maskShift]
        cimaCmdShift?.post(tap: .cghidEventTap)
        soltarModificadores()
        i += 2
    case "scroll":
        let rx = Double(args[i + 1])!, ry = Double(args[i + 2])!, delta = Int32(args[i + 3])!
        let evento = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: delta, wheel2: 0, wheel3: 0)!
        postar(evento, rx, ry)
        i += 4
    case "ctrlscroll":
        // B.11 fatia 15: roda com Ctrl segurando — o gesto de zoom do leitor
        // fiel (wheel com ctrlKey no pdf.mjs). delta<0 = roda para cima.
        let rxC = Double(args[i + 1])!, ryC = Double(args[i + 2])!, deltaC = Int32(args[i + 3])!
        let eventoC = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: deltaC, wheel2: 0, wheel3: 0)!
        eventoC.flags = .maskControl
        postar(eventoC, rxC, ryC)
        i += 4
    case "ctrlkey":
        // B.11 fatia 15: Ctrl+<virtualKeyCode> (ex.: 24 = =, o Ctrl+= do zoom
        // fiel, que aceita meta OU ctrl em pdf-zoom.mjs).
        let codigoCtrl = CGKeyCode(UInt16(args[i + 1])!)
        let baixoCtrl = CGEvent(keyboardEventSource: nil, virtualKey: codigoCtrl, keyDown: true)
        baixoCtrl?.flags = .maskControl
        baixoCtrl?.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.06)
        let cimaCtrl = CGEvent(keyboardEventSource: nil, virtualKey: codigoCtrl, keyDown: false)
        cimaCtrl?.flags = .maskControl
        cimaCtrl?.post(tap: .cghidEventTap)
        soltarModificadores()
        i += 2
    case "wait":
        Thread.sleep(forTimeInterval: Double(args[i + 1])! / 1000.0)
        i += 2
    default:
        fputs("gestos: op desconhecida \(args[i])\n", stderr)
        exit(2)
    }
}
