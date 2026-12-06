# Avisos e licenças de terceiros

O código do Summa é de Lucas Faria, licenciado sob a **GPL-3.0** ([LICENSE](LICENSE)) a partir da próxima versão. As versões publicadas antes disso seguem sob a licença MIT com que foram lançadas.

Este arquivo lista o que vem junto do código ou do pacote do app e a licença de cada parte. Os textos completos ficam em `desk/assets/licenses/`, `desk/src/fonts/` e em Sobre, Créditos, dentro do app.

## Código e arte adaptados ou embutidos

| Componente | Licença | Onde |
| --- | --- | --- |
| T3 Code (pingdotgg/t3code), desenho do quadro de visualizações, da prévia e dos tokens de tema, adaptado | MIT, © 2026 T3 Tools Inc. | `desk/style.css`, `desk/src/extensions/mesa-activity/` |
| Lucide, ícones da interface | ISC, © Lucide Contributors (partes do Feather, MIT, © Cole Bemis) | `desk/assets/licenses/lucide.txt` |
| Lobe Icons, logos de provedores | MIT, © 2023 LobeHub | `desk/assets/licenses/lobe-icons.txt` |
| IBM Plex Sans e Mono; STIX Two Text e Math | SIL OFL 1.1 | `desk/src/fonts/` |

## Dependências de produção

| Pacote | Licença |
| --- | --- |
| electron 45.6.1 | MIT |
| pdfjs-dist | Apache-2.0 |
| dompurify | MPL-2.0 ou Apache-2.0 |
| marked, katex, chart.js, @codemirror/* | MIT |

## Só no desenvolvimento, fora do app instalado

- `@anthropic-ai/claude-agent-sdk` (proprietário, "All rights reserved") fica em `devDependencies`, só para os testes do motor Claude dormente. Não entra no pacote instalado nem no código distribuído.

## Baixado na máquina de quem usa, não distribuído

- **OpenCode 2.3.2** (MIT): o app baixa o pacote fixado em `desk/src/tested-versions.json` e confere a integridade.
- **GeoGebra**: o pacote offline é baixado no setup, sob a licença não comercial do GeoGebra (geogebra.org/license). O app não o redistribui.
