//! Em qual endereço a Foto do celular escuta (B.11 phone, DECISÃO D23):
//! porte fiel de `desk/phone-network.cjs` da 1.5.3 — só a faixa privada da
//! RFC 1918, nunca VPN/ponte/virtual/loopback, ordenado do mais provável
//! ao menos. A enumeração das interfaces é a única dependência nova do
//! porte (`if-addrs`): o std do Rust não lista interfaces de rede.
//!
//! O casamento de nomes reproduz as duas regexes fiéis
//! (`VIRTUAL_NAME`/`LAN_NAME`) com prefixos e substrings, sem crate de regex.

use serde::Serialize;

/// Candidato a endereço da Foto do celular, do mais provável ao menos.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CandidatoPhone {
    pub name: String,
    pub address: String,
}

/// Uma interface enumerada, antes do filtro fiel.
#[derive(Debug, Clone)]
pub struct InterfaceEnumerada {
    pub name: String,
    pub address: String,
    pub ipv4: bool,
    pub internal: bool,
}

/// Prefixos de interface que nunca são a rede local de verdade (a regex
/// fiel: `/^(lo|utun|tun|tap|ppp|ipsec|wg|tailscale|zt|bridge|vmnet|
/// vboxnet|docker|veth|br-|virbr|awdl|llw|anpi|gif|stf)/i`).
const PREFIXOS_VIRTUAIS: [&str; 21] = [
    "lo", "utun", "tun", "tap", "ppp", "ipsec", "wg", "tailscale", "zt", "bridge", "vmnet",
    "vboxnet", "docker", "veth", "br-", "virbr", "awdl", "llw", "anpi", "gif", "stf",
];
/// Substrings que denunciam túnel, VPN ou máquina virtual (o resto da regex).
const SUBSTRINGS_VIRTUAIS: [&str; 11] = [
    "vpn",
    "virtual",
    "vethernet",
    "hyper-v",
    "vmware",
    "virtualbox",
    "loopback",
    "tailscale",
    "zerotier",
    "wireguard",
    "bluetooth",
];

fn eh_virtual(name: &str) -> bool {
    let lower = name.to_lowercase();
    PREFIXOS_VIRTUAIS.iter().any(|p| lower.starts_with(p))
        || SUBSTRINGS_VIRTUAIS.iter().any(|s| lower.contains(s))
}

/// Wi-Fi e Ethernet de verdade: macOS `en0…`, Linux (`eth`, `enp`, `wlan`,
/// `wlp`), Windows ("Wi-Fi", "Ethernet") — a regex `LAN_NAME` fiel.
fn eh_lan(name: &str) -> bool {
    let lower = name.to_lowercase();
    if lower.starts_with("en") {
        if lower[2..].starts_with(|c: char| c.is_ascii_digit()) {
            return true;
        }
    }
    ["eth", "enp", "eno", "ens", "wlan", "wlp", "wl", "wi-fi", "wifi", "ethernet"]
        .iter()
        .any(|p| lower.starts_with(p))
}

/// Só a faixa privada da RFC 1918 é candidata (-1 para o resto): num IP
/// público o servidor exporia a Foto à internet. Fora ficam 100.64/10
/// (CGNAT/malha) e 169.254/16 (DHCP não respondeu).
fn private_rank(address: &str) -> i32 {
    let mut partes = address.split('.');
    let a: i32 = partes.next().and_then(|s| s.parse().ok()).unwrap_or(-1);
    let b: i32 = partes.next().and_then(|s| s.parse().ok()).unwrap_or(-1);
    if a == 192 && b == 168 {
        return 0;
    }
    if a == 10 {
        return 1;
    }
    if a == 172 && (16..=31).contains(&b) {
        return 1;
    }
    -1
}

/// Chave de ordenação natural do nome (`localeCompare` com `numeric: true`
/// da fiel, aproximada): prefixo não numérico e o número final dele.
fn chave_natural(name: &str) -> (String, u64) {
    let mut prefixo = name;
    let mut numero = 0u64;
    loop {
        match prefixo.chars().last() {
            Some(c) if c.is_ascii_digit() => {
                numero = numero * 10 + c.to_digit(10).unwrap() as u64;
                prefixo = &prefixo[..prefixo.len() - 1];
            }
            _ => break,
        }
    }
    (prefixo.to_lowercase(), numero)
}

/// Filtra e ordena as interfaces enumeradas como o `lanCandidates` fiel.
pub fn candidatos_desde(enumeradas: &[InterfaceEnumerada]) -> Vec<CandidatoPhone> {
    let mut achados: Vec<(i32, String, u64, CandidatoPhone)> = Vec::new();
    for item in enumeradas {
        if eh_virtual(&item.name) || !item.ipv4 || item.internal {
            continue;
        }
        let posto_privado = private_rank(&item.address);
        if posto_privado < 0 {
            continue;
        }
        let rank = (if eh_lan(&item.name) { 0 } else { 10 }) + posto_privado;
        let (prefixo, numero) = chave_natural(&item.name);
        achados.push((
            rank,
            prefixo,
            numero,
            CandidatoPhone {
                name: item.name.clone(),
                address: item.address.clone(),
            },
        ));
    }
    achados.sort_by(|a, b| (a.0, &a.1, a.2).cmp(&(b.0, &b.1, b.2)));
    achados.into_iter().map(|(_, _, _, c)| c).collect()
}

/// Enumera as interfaces do sistema e devolve os candidatos fiéis.
pub fn candidatos_lan() -> Vec<CandidatoPhone> {
    use std::net::IpAddr;
    let enumeradas: Vec<InterfaceEnumerada> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .map(|iface| InterfaceEnumerada {
            ipv4: matches!(iface.ip(), IpAddr::V4(_)),
            internal: iface.is_loopback(),
            name: iface.name.clone(),
            address: iface.ip().to_string(),
        })
        .collect();
    candidatos_desde(&enumeradas)
}

#[cfg(test)]
mod test_rede {
    use super::{candidatos_desde, InterfaceEnumerada};

    fn iface(name: &str, address: &str) -> InterfaceEnumerada {
        InterfaceEnumerada {
            name: name.to_string(),
            address: address.to_string(),
            ipv4: true,
            internal: false,
        }
    }

    #[test]
    fn filtra_virtual_publica_e_interna_e_ordena() {
        let lista = vec![
            iface("utun3", "192.168.0.9"),      // VPN: fora
            iface("en0", "192.168.0.4"),        // Wi-Fi privado: primeiro
            iface("en1", "100.64.0.2"),         // CGNAT: fora
            iface("eth0", "10.0.0.5"),          // privado rank 1
            iface("bridge0", "192.168.0.10"),   // ponte: fora
            iface("en2", "8.8.8.8"),            // público: fora
            iface("wlan0", "172.20.10.2"),      // hotspot de iPhone: rank 1
            iface("en3", "169.254.1.1"),        // sem DHCP: fora
            InterfaceEnumerada {
                name: "en4".into(),
                address: "192.168.9.9".into(),
                ipv4: false,
                internal: false,
            }, // IPv6: fora
        ];
        let achados = candidatos_desde(&lista);
        let enderecos: Vec<&str> = achados.iter().map(|c| c.address.as_str()).collect();
        assert_eq!(enderecos, vec!["192.168.0.4", "10.0.0.5", "172.20.10.2"]);
        assert_eq!(achados[0].name, "en0");
    }
}
