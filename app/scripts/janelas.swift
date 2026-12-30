import AppKit
import CoreGraphics
import Foundation

// Todas as janelas na tela do pid dado, uma por linha:
// "<numero> <x>,<y>,<largura>,<altura>", da maior para a menor.
// O janela.swift (fatias 5/6) só devolve a maior; a fatia 7 da B.11
// precisa enxergar o painel nativo do SO (NSOpenPanel) ao lado da
// janela principal para fotografá-lo e clicar por coordenada.
// O modo --alerta lista as janelas do com.apple.UserNotificationCenter
// (alertas nativos do rfd sem .parent()), uma por linha:
// "<numero> <pidDono> <x>,<y>,<largura>,<altura>", da maior para a
// menor, ignorando área 0. Um pidDono opcional ao lado de --alerta
// (janelas.swift <pidDono> --alerta ou janelas.swift --alerta <pidDono>)
// restringe às janelas daquela UserNotificationCenter — a limpeza do
// diálogo de confirmação confere só o id aberto pela prova.
// Uso: swift janelas.swift <pid> | swift janelas.swift --alerta [pidDono]
guard CommandLine.arguments.count > 1 else {
    fputs("uso: janelas.swift <pid|--alerta [pidDono]>\n", stderr)
    exit(2)
}
let argumentos = Array(CommandLine.arguments.dropFirst())
let modoAlerta = argumentos.contains("--alerta")
var pid: Int32 = 0
var filtroAlerta: Int32? = nil
if modoAlerta {
    let restantes = argumentos.filter { $0 != "--alerta" }
    guard restantes.count <= 1 else {
        fputs("uso: janelas.swift <pid|--alerta [pidDono]>\n", stderr)
        exit(2)
    }
    if let texto = restantes.first {
        guard let pidLido = Int32(texto) else {
            fputs("uso: janelas.swift <pid|--alerta [pidDono]>\n", stderr)
            exit(2)
        }
        filtroAlerta = pidLido
    }
} else {
    guard argumentos.count == 1, let pidLido = Int32(argumentos[0]) else {
        fputs("uso: janelas.swift <pid|--alerta [pidDono]>\n", stderr)
        exit(2)
    }
    pid = pidLido
}
guard let lista = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
    exit(1)
}
var donosAlerta = Set<Int32>()
if modoAlerta {
    for app in NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.UserNotificationCenter") {
        donosAlerta.insert(app.processIdentifier)
    }
}
var janelas: [(numero: Int32, pidDono: Int32, x: Double, y: Double, largura: Double, altura: Double)] = []
for janela in lista {
    guard let dono = janela[kCGWindowOwnerPID as String] as? Int32 else { continue }
    if modoAlerta {
        guard donosAlerta.contains(dono) else { continue }
        if let filtro = filtroAlerta, dono != filtro { continue }
    } else {
        guard dono == pid else { continue }
    }
    guard let numero = janela[kCGWindowNumber as String] as? Int32 else { continue }
    let limites = janela[kCGWindowBounds as String] as? [String: Any] ?? [:]
    let x = limites["X"] as? Double ?? 0
    let y = limites["Y"] as? Double ?? 0
    let largura = limites["Width"] as? Double ?? 0
    let altura = limites["Height"] as? Double ?? 0
    if modoAlerta && largura * altura <= 0 { continue }
    janelas.append((numero, dono, x, y, largura, altura))
}
janelas.sort { $0.largura * $0.altura > $1.largura * $1.altura }
for janela in janelas {
    if modoAlerta {
        print("\(janela.numero) \(janela.pidDono) \(Int(janela.x)),\(Int(janela.y)),\(Int(janela.largura)),\(Int(janela.altura))")
    } else {
        print("\(janela.numero) \(Int(janela.x)),\(Int(janela.y)),\(Int(janela.largura)),\(Int(janela.altura))")
    }
}
