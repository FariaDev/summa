# Avisos e licenças de terceiros

O código do Summa é de Lucas Faria, licenciado sob a **GPL-3.0-only** ([LICENSE](LICENSE)) a partir da versão 1.5.0. As versões anteriores seguem sob a licença MIT com que foram lançadas.

Este arquivo lista o que vem junto do código ou do pacote do app e a licença de cada parte. Os textos completos ficam em `app/casca-real/assets/licenses/`, `app/casca-real/src/fonts/` e em Sobre, Créditos, dentro do app.

## Código e arte adaptados ou embutidos

| Componente | Licença | Onde |
| --- | --- | --- |
| T3 Code (pingdotgg/t3code), desenho do quadro de visualizações, da prévia e dos tokens de tema, adaptado | MIT, © 2026 T3 Tools Inc. | `app/casca-real/style.css`, `app/casca-real/src/extensions/mesa-activity/` |
| Lucide, ícones da interface | ISC, © Lucide Contributors (partes do Feather, MIT, © Cole Bemis) | `app/casca-real/assets/licenses/lucide.txt` |
| Lobe Icons, logos de provedores | MIT, © 2023 LobeHub | `app/casca-real/assets/licenses/lobe-icons.txt` |
| Wix Madefor Text, IBM Plex Mono e STIX Two Text | SIL OFL 1.1 | `app/casca-real/src/fonts/` |

## Dependências de produção

| Pacote | Licença |
| --- | --- |
| tauri e os plugins dele | MIT ou Apache-2.0 |
| pdfjs-dist | Apache-2.0 |
| dompurify | MPL-2.0 ou Apache-2.0 |
| marked, katex, chart.js, @codemirror/* | MIT |

## Baixado na máquina de quem usa, não distribuído

- **OpenCode 2.4.6** (MIT): o app baixa o pacote fixado em `app/casca-real/src/tested-versions.json` e confere a integridade.
- **GeoGebra**: o pacote offline é baixado no setup, sob a licença não comercial do GeoGebra (geogebra.org/license). O app não o redistribui.
