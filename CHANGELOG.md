# Novidades da Summa

## 1.5.4

A última Summa neste formato. Ela existe para levar você à **Summa 2**, o app novo, pelo botão **Atualizar**.

- **Passagem para a Summa 2:** quando a 2 sair, a 1.5.4 a encontra, baixa o instalador, confere a assinatura e só troca se tudo der certo. A 2 só abre depois de a 1.5.4 fechar, para copiar tudo o que você fez. Se algo falhar, a 1.5.4 volta. Seus estudos são copiados na primeira abertura da 2, e a pasta antiga fica.
- **Antes de atualizar:** envie, salve ou copie o que estiver escrito dentro de um livro. Uma pergunta não enviada ou uma nota não salva ali se perde quando o app fecha. O rascunho do tutor e o da conversa à parte passam para a 2.
- **Para voltar:** no macOS e no Linux, a versão antiga fica ao lado da nova, como **Summa 1.5.4 (anterior)**. No Windows, desinstale a Summa 2 e abra `electron.exe` em `%LOCALAPPDATA%\Programs\Summa`. O que você fizer na 2 não volta para a 1.5.4.
- **Instalação por zip ou clone:** a 2 é um app instalado. Use a troca para o instalador no **Sobre**.

## 1.5.3

Correções e acabamento da 1.5.2: o PDF abre mais rápido, as gravações não se perdem numa falha de disco e a interface passou por cinco rodadas de revisão visual. Quem tem a 1.5.x recebe pelo **Atualizar**.

### PDF e leitores

- **O PDF pinta antes do layout completo:** as páginas em volta da que você estava aparecem primeiro, e o resto é medido em segundo plano. Trocar de PDF não herda mais a página do documento anterior (#835).
- **Erro do pdf.js não aparece cru:** um PDF que não abre ou uma página que não renderiza mostram o motivo e o que fazer (#842, #850).
- **Ajustar à largura** nos Livros aplica na hora do clique (#821).

### Gravação e configurações

- **Falha de disco não perde estado:** o `desk.json` e o `config.json` são gravados de forma atômica, e falhas repetidas viram um aviso que fica na tela (#841, #849, #830).
- **Configurações:** falha ao salvar fica visível no rodapé, e caminhos longos cortam pelo meio com o caminho completo ao passar o mouse (#871, #753).

### Tutor e chat

- **O tutor usa só o OpenCode.** Sessões antigas do Claude abrem para leitura, e uma conversa antiga com turno em andamento pode continuar no OpenCode (#721, #888, #894).
- **Turnos mais firmes:** eventos repetidos ou atrasados do motor não partem a resposta em duas bolhas, não reabrem um turno fechado e não pintam na conversa errada (#820, #824, #825, #829, #875).
- **Resposta parada ganha marca**, e o erro do tutor oferece uma saída (#883, #868).
- **Recusa no chat lateral** mostra o motivo do catálogo, sem erro cru (#688).
- **Primeira abertura:** depois de instalar o OpenCode, a Mesa o encontra, e o painel de contas reconsulta e fica com o tutor ligado (#857, #862).

### Tela

- **Estados vazios e de carregamento** em toda a Mesa: chat vazio com convite centrado, caderno vazio que nomeia o marcador da resposta, GeoGebra que volta ao carregando (#869, #784, #787, #884).
- **Contraste AA** no hover, nas bordas e nos controles desligados; o seletor de modelo ficou legível (#819, #868).
- **Teclado nos popovers:** o foco entra no popover, e o Esc devolve o foco para onde estava (#826).
- **900 px:** a primeira abertura cabe inteira em cada passo, o chat lateral mantém o rótulo "Atualizar contexto" e o leitor mantém o total de páginas (#890, #898, #754).
- **Quadro e GeoGebra:** controle de passos do Quadro fácil de achar, Quadro em tela cheia, e o GeoGebra abre com o teclado recolhido sem repetir a dica (#876, #890, #785).
- **Em inglês,** a primeira pintura não mostra texto em português (#886). Os textos da interface foram revisados nos dois idiomas (#811, #837).
- **Sobre** mostra a versão da Summa, um botão de atualizar só e o OpenCode no painel (#872).

### Desenvolvimento

- **CI:** os jobs Linux rodam no Ubuntu 26.04, os testes de janela pararam de falhar ao acaso, e há ensaio de atualização no macOS e no Linux (#812, #821, #818).
- **Hunts afetados rodam na PR**, a suíte tem teto de tempo para abrir a Mesa e um PDF, e o motor Claude saiu do código (#863, #822, #721).
- **Segurança:** o inventário de canais internos cobre todo o `desk/` (#633, #637).

## 1.5.2

Correções da 1.5.1, com foco em segurança e na proteção das suas configurações. Quem tem a 1.5.x recebe pelo **Atualizar**.

### Segurança

- **Ações que não têm volta pedem confirmação do sistema:** restaurar um backup, atualizar, trocar de versão e remover a chave do OpenCode abrem um diálogo nativo antes de fazer qualquer coisa. A chave aparece só como pontos, e apertar Enter cancela (#634).
- **Só a janela da Mesa fala com o app:** todo pedido interno confere de onde veio, e um canal novo nasce fechado até ganhar regra (#633).
- **Links e pastas conferidos no app:** link externo e caminhos escolhidos na primeira abertura são validados antes de abrir. O registro de erros tem um tamanho máximo (#635, #636, #637).

### Configurações

- **O `config.json` não fica pela metade:** a gravação é atômica. Um arquivo ilegível vai para uma cópia de quarentena em vez de ser sobrescrito, e o app recupera dele o cofre, a pasta de dados e as matérias que ainda dá para ler (#664, #684).
- **Esc com edição pendente pergunta antes de descartar.** Salvar mantém a matéria cuja pasta sumiu, e Aparência e Avisos só mostram Salvar/Cancelar quando há mudança (#663, #667, #624).
- **Cada escolha tem um controle só,** e as Configurações seguem uma família de controles (#625).

### Tutor e chat

- **Trocar de matéria é mais rápido:** a conexão do tutor fica guardada e volta quando você retorna à matéria (#641). Uma mensagem enviada enquanto o tutor ainda liga sai na matéria certa (#642).
- **A atividade criada pelo tutor aparece** depois de passar pela aba Livre. Antes ela podia sumir com "A sessão mudou" (#746).
- **Chat lateral:** o envio não atravessa a suspensão do computador nem a troca de conversa, e o aviso de limite usa o mesmo seletor de modelo do chat (#615, #685, #686).
- **Turno recusado** pelo modelo ou pela conta ganha uma marca no histórico, também no chat lateral e nos Livros, sem texto cru (#577, #653).
- **"Chamando o tutor"** aparece só uma vez, no rodapé (#627). O modelo escolhido continua salvo depois de recuperado (#651, #652).
- **Compactação que falha** vira uma linha no histórico com o motivo (#599).

### Livros

- **Quiz e gabarito:** alternativas quase iguais não viram cartões repetidos, e gabaritos com título curto ("Answers", "Respostas") não viram capítulo (#572, #658, #659, #661).
- **Tutor dos Livros** com o mesmo chip, o mesmo campo e os botões do chat, que dizem por que estão desligados (#616, #628). O botão Resolver das bordas nasce dentro da folha (#687).

### Tela

- **900 px:** a aba Livre aparece uma vez só na barra, um leitor só quando dois não cabem legíveis, e o layout de dois leitores insiste até caber (#578, #613, #617, #618).
- **Textos sem saída** agora dizem o próximo passo, e a legenda de captura indisponível ensina a conectar o Ambitus (#626, #629).
- **GeoGebra:** um snapshot que falha ao salvar não perde a construção aberta (#689).
- **Primeira abertura:** a frase do login fica acima de Mais opções, a pasta das notas é escolhida ali e o Obsidian é opcional. O passo do tutor cita só os motores que você pode usar (#584, #590, #725).
- **Atualizar:** o limite da API do GitHub não esconde mais que existe versão nova (#598).

### Desenvolvimento

- **OpenCode 2.4.6** fixado (#608).
- **CI mais confiável:** os testes de janela do Windows e do Linux pararam de falhar ao acaso. O check "vermelho sem o conserto" roda dos dois lados, e a evidência visual segue CSS e `createRequire` (#677–#682, #712).
- **Mutantes do diff** com Stryker, informativo, e a primeira instalação testada de ponta a ponta (#546, #609).

## 1.5.1

Correções da 1.5.0, a maioria na aba **Livros** e no tutor. Quem tem a 1.5.0 recebe pelo **Atualizar**.

### Novidades

- **Marcas no leitor de Livros:** marque páginas e guarde trechos com uma nota opcional pela barra de baixo do leitor (#346).

### Correções

- **Tutor nos Livros:** o tutor dos Livros funciona com o OpenCode e usa o mesmo seletor de modelo do chat, compacto no rodapé do campo (#521, #548).
- **Quiz e prova dos Livros:** as alternativas mostram o texto, não só a letra; quando o quiz da seção falha, a tela diz o motivo. O gabarito do fim do livro não vira capítulo nem oferece prova (#519, #534, #581).
- **Índice dos Livros:** artigos e materiais com numeração difícil ganham um índice na ordem certa; um índice embutido no PDF só é aceito quando as páginas dele batem com o texto (#517, #518, #520, #541).
- **Leitor de Livros:** o menu fecha ao escolher a vista, e o título longo do livro termina em reticências (#526, #527).
- **Modelo do tutor:** a Mesa mantém o modelo escolhido ao reabrir e avisa quando ele deixou de existir. Uma pergunta recusada porque o modelo ficou indisponível ganha uma marca no histórico, e o rodapé do seletor de modelo não fica mais fora da lista (#528, #555, #567).
- **Cartões de revisão:** o cartão proposto pelo tutor usa a sua fala, e o cartão sobre um exercício dos Livros grava a referência do livro, não a do PDF aberto (#536, #582).
- **Primeira abertura:** **Chamar o tutor** mostra que está ligando e vale para a matéria criada em seguida. Os passos usam o ícone de visto, o texto repetido saiu e **Pular por agora** ficou discreto. **Tentar de novo** recebe o foco de volta quando a instalação do OpenCode falha (#576, #583).
- **Matérias:** uma matéria removida nas **Configurações** não volta na abertura seguinte. Trocar de matéria logo ao abrir não derruba a subida do tutor (#516, #538).
- **Chat lateral e Montar PDF:** o chat lateral usa o mesmo cartão e as mesmas ações do chat principal; a **Origem** do Montar PDF usa o seletor de material, sem texto sobrando (#559, #560).
- **Ajustes de tela:** os botões **Resolver** vizinhos dividem uma coluna, e o balão de dica fecha quando o item que ele aponta some (#550, #561).
- **Traduções:** mensagens com argumentos não aparecem mais como código ou dentro de outra frase (#558, #563).

### Desenvolvimento

- **Provas no CI:** fumaça com o OpenCode real e um provedor de modelo falso, capturas de tela verificadas no CI, `verify:flow` para ver o próprio trabalho e um check que roda os testes novos sem o conserto para confirmar que eles falham (#522, #529, #544).
- **Testes de propriedades** com fast-check no cartão de revisão, no quiz e nas traduções (#545).
- **Automação isolada:** testes e agentes não abrem o cofre real de quem usa o app (#571).
- **Site:** a demonstração segue o novo visual, com Livros, Plano e Quadro.

## 1.5.0

A Mesa ganhou um novo visual, uma estante para estudar livros por trechos e um Quadro interativo na aba **Livre**. O tutor também ajuda a se preparar para provas e a retomar o que ficou difícil no **Caderno**.

### Novidades

- **Aba Livros:** importe um PDF para a estante, confira e ajuste o índice de blocos e leia por trechos, com o restante da página encoberto quando necessário. Com **Perguntar aqui**, o tutor responde sobre o trecho atual sem antecipar o próximo. Em **Antes de seguir**, verifique o que entendeu e leve itens para o Caderno. Nos exercícios, peça dicas, tente resolver antes de consultar a resposta do apêndice e, se quiser, faça uma prova ao fim do capítulo (#261, #265, #271, #274, #275, #280, #357).
- **Quadro na aba Livre:** abra peças interativas lado a lado com os PDFs da sessão ou leve uma peça da matéria ao Livre sem perder o vínculo. Siga um roteiro por etapas, pergunte sobre um passo e experimente alternativas em **E se…**. O tutor pode criar e revisar a peça sem apagar o estado, inspecionar quadros-chave e propor exemplos como vetores, árvores e pilhas (#260, #264, #272, #276, #278, #281).
- **Semana de prova:** o **Contexto** avisa sobre provas próximas e oferece atalhos para pedir um plano de estudo ou um simulado. Na rodada sem dicas, tente resolver antes de entregar para só então receber ajuda (#273, #277, #282).
- **Caderno e tutor:** filtre a revisão por tipo de erro, veja quais padrões mais se repetem e consulte as anotações da matéria ao lado da revisão. O tutor pode começar um assunto com um diagnóstico curto, consultar o progresso registrado pela Mesa e seguir um modo de treino opcional (#258, #263, #285, #356, #360, #363).
- **Matemática no campo de mensagem:** as fórmulas em LaTeX aparecem formatadas enquanto você escreve (#286).
- **Escolha de abas:** em **Configurações → Abas**, decida quais ferramentas ficam visíveis na Mesa (#329).
- **Busca na web do tutor:** há uma opção para permitir pesquisas na web, desligada por padrão e disponível no OpenCode (#364, #401).

### Melhorias

- **Novo visual da Mesa:** a interface ganhou um redesenho, com ajustes no roteiro do Quadro, na estante de Livros e nos contadores e ações do leitor. A estante, o leitor e o Quadro se ajustam a janelas estreitas e largas. As telas vazias e a primeira abertura têm menos texto repetido, e **Leitura ativa** segue o mesmo padrão dos demais controles (#301, #330, #345, #349, #351, #400).
- **Atualização sem surpresa:** veja o progresso do download no aviso e no **Sobre**; a Mesa só reinicia quando você pede. **Cancelar** aparece como ação secundária (#259, #269).
- **Mais fácil de acompanhar:** o filtro selecionado do Caderno tem mais contraste e permanece à vista depois de **Errei**. As abas do Quadro seguem o estilo das outras abas, e ao voltar do Caderno ou do leitor de Livros o foco retorna à aba da matéria ou ao livro aberto (#266, #267, #268, #309, #310).
- **Plano e estudo:** a data da prova segue o formato do seu idioma. O **Contexto** chama a atenção para o estudo passivo (#270, #297).
- **Fórmulas nas leituras do tutor:** ao encontrar fórmulas, o leitor de livros avisa e a leitura de PDFs da Mesa envia também a imagem da página para ajudar na interpretação (#257, #369).
- **Abertura e PDFs mais leves:** a primeira janela não espera a descoberta dos motores, e os leitores de PDF compartilham um processo de trabalho e ajustam o tamanho de renderização à tela para usar menos memória (#323, #407).
- **Anotações do Caderno:** a busca encontra palavras mesmo quando você não digita os acentos (#436).
- **Compartilhar:** escolha a pasta de destino da exportação. O menu compacto mostra nomes longos de matérias sem estourar a largura (#454, #455).
- **OpenCode:** versão testada atualizada para 2.3.2 (#417).

### Correções

- **Busca no PDF:** encontra frases divididas em linhas, palavras hifenizadas entre linhas e acentos representados de outra forma no arquivo. Também percorre todas as ocorrências, inclusive várias na mesma página, e avisa sobre o limite de busca em vez de dizer que não encontrou texto em páginas que não pesquisou (#314, #318, #320, #430, #453).
- **Controles da busca no PDF:** Ctrl+F abre a busca no leitor visível; Esc fecha a busca mesmo depois que o campo perde o foco; editar a busca ou fechá-la pelo botão limpa os destaques antigos. Confirmar caracteres em um teclado de composição não dispara a busca (#302, #307, #319, #439, #440).
- **Mudança de idioma:** os leitores de PDF, o leitor de Livros e os itens da bandeja da mensagem se atualizam sem precisar fechar e reabrir. Também dá para acessar a prévia de imagens da bandeja pelo teclado (#303, #305, #306, #312).
- **Campo de mensagem:** valores em dinheiro com cifrão escapado não viram fórmulas, e contas alinhadas curtas não exibem uma barra de rolagem desnecessária. Uma referência de **Perguntar aqui** preparada enquanto outra mensagem está sendo enviada não desaparece (#298, #300, #321).
- **Plano:** uma tarefa longa não bloqueia as abas do cabeçalho; vincular uma tarefa usa o leitor visível, não um recolhido. As setas do plano não viram páginas do PDF, a data de prova em edição não se perde ao fechar o plano e o botão de nova tarefa informa quando o limite de 200 foi atingido (#304, #447, #457, #461, #464).
- **Configurações e primeira abertura:** Enter de um teclado de composição não salva o formulário nem avança antes da hora no passo **Nome**; Esc em composição não fecha as Configurações. Depois de filtrar as opções, as setas mantêm o foco em abas visíveis (#308, #311, #313, #442).
- **Busca nas Configurações:** encontra os controles de **Abas** e o campo da pasta de PDFs, não exibe opções desativadas por política e mostra e foca a linha da nova matéria ao adicioná-la pelos resultados (#432, #433, #441, #458).
- **Livre e Quadro:** importar um PDF não duplica a extensão. O aviso de aba vazia não aparece por baixo do Caderno e do GeoGebra. Abrir uma peça preserva o passo que acabou de ser editado, mesmo se a gravação ainda estiver pendente, e recarregar o histórico não fecha quadros abertos (#284, #299, #335, #342, #344).
- **Livros e figuras:** a capa já começa marcada como lida. A abertura de uma página com figura tem mais tempo e informa em que etapa parou se não terminar (#331, #341).
- **Histórico e chat lateral:** o histórico continua no topo ao formatar a primeira mensagem. A busca da conversa não reage a teclas de composição, e o chat lateral encaixado restaura o foco do teclado (#333, #423, #456).
- **Conversas e retomada:** o histórico mantém o trecho que você está lendo quando uma resposta acima cresce. O fim da resposta continua à vista ao encolher a janela, tanto no chat principal quanto no lateral. A lista de conversas não mistura matérias, falhas temporárias de leitura não prendem a sessão como indisponível e, se **Esquecer** falhar, ainda dá para tentar de novo (#471, #474, #483, #489, #493, #509).
- **Busca e atalhos:** o Guia e a paleta voltam ao topo a cada busca; o menu de comandos respeita Esc mesmo enquanto carrega. **Buscar nos estudos** limpa os resultados da consulta anterior e avisa se não consegue abrir o chat lateral; a busca no chat destaca também frases que atravessam linhas (#470, #480, #487, #491, #492, #502).
- **Leitores e materiais:** o sumário não reabre sozinho depois de Esc, o atalho de zoom só age quando há um PDF aberto e **Numeração impressa** continua funcionando após trocar de idioma. No seletor, pastas com nomes que diferem só por espaços ficam separadas, e o teclado segue a pasta clicada (#477, #478, #485, #486, #488).
- **PDFs e fórmulas do tutor:** citações de arquivos com extensão `.PDF` são clicáveis, e um recorte que falhou não gera uma citação de fórmula. O diálogo do PDF do tutor abre no idioma escolhido, o gabarito não ganha caixas de resposta e os preços em reais e as fórmulas depois de trechos entre crases são formatados corretamente (#475, #479, #482, #484, #490, #505).
- **GeoGebra:** uma captura que termina depois da troca de matéria não sobrescreve a outra matéria; o aviso do painel acompanha a mudança de idioma (#476, #508).
- **Plano e Estatísticas:** manter Enter pressionado não cria tarefas repetidas. O intervalo personalizado conserva datas preenchidas pela metade e as barras diárias identificam a data, não só o dia da semana (#497, #499, #500).
- **Configurações e controles:** o nome acompanha o layout selecionado, o seletor de densidade mantém o estilo ao trocar de idioma e o foco volta para **Tentar de novo** se a instalação iniciada pelas Novidades falhar (#494, #506, #507).
- **OpenCode e tutor:** um download sem conteúdo mostra um aviso de rede em vez de quebrar a instalação. Fechar o diálogo do OpenCode limpa a oferta de chave, a dica do tutor acompanha a perda de rede, manter o atalho pressionado não alterna a tela cheia repetidamente e selecionar PDFs em sequência respeita o limite de anexos. Se copiar uma figura falhar na conversão, o chat mostra um aviso (#469, #473, #481, #495, #496, #504).
- **Foco no teclado:** a lista de ferramentas fecha assim que o cursor sai da menção; se salvar uma nota falhar, o foco fica em **Guardar** para tentar novamente (#501, #503).
- **Caderno e anotações:** campos que contêm `|` não misturam itens da agenda de revisão. Cancelar o descarte recupera o rascunho de anotação, Esc em composição não fecha o editor e uma alteração de conteúdo é detectada antes que uma nota da matéria seja sobrescrita (#421, #424, #438, #444).
- **Busca na web:** o OpenCode aplica a preferência também à sessão já aberta; links malformados do arXiv são tratados como inválidos (#425, #427).
- **Conferir e recortes:** o atalho não rouba o foco quando a captura está indisponível; um clique perto da borda não cria um recorte de 1 × 1 pixel (#426, #429).
- **Calculadora e diálogos:** a calculadora recusa resultados intermediários não finitos, e os diálogos de **Explorar** têm nomes para leitores de tela (#437, #463).
- **Estatísticas:** o gráfico conta blocos de estudo menores que um minuto e não mostra resultados antigos se faltar uma data do intervalo personalizado (#448, #450).
- **Backup:** ajustes não salvos sobrevivem à troca de abas, e cancelar a confirmação de restauração limpa a prévia descartada (#449, #462).

### Desenvolvimento

- **Licença e distribuição:** a versão 1.5.0 passa a ser licenciada sob **GPL-3.0-only**; as anteriores continuam sob MIT. O SDK proprietário do Claude não é mais distribuído no app instalado (#402, #403).
- **Projetos e documentação:** estudos, protótipos e decisões para Quadro e Livros; roteiro para testar a rodada sem dicas; documentação datada arquivada e instruções para agentes reduzidas, com referências verificadas por testes (#222, #242, #279, #352, #404).
- **Testes do Quadro, Livros e OpenCode:** banco de seis pedidos para comparar peças entre modelos, correção dos portões no Debian e no macOS e do teste de recusa da série OpenCode 1.19.x. A suíte fecha o leitor de notas sem deixar processos, espera o modo de tela cheia do Quadro encerrar e aguarda o seletor de provedores carregar (#262, #283, #325, #332, #339, #340).
- **Portões e CI:** limite de memória para a Mesa com PDFs, calibrado no Mac; hunts no Linux e testes de janela de Livros, Quadro e atividades no macOS. A auditoria manual de capturas saiu da suíte de janelas, o teste de provas passou a lidar com JSON ainda incompleto e as janelas do Windows passaram a seis fatias balanceadas. Sintaxe, tipos e lint rodam uma vez no Ubuntu, sem repetição nos demais sistemas (#322, #324, #350, #406, #408, #410, #413).
- **Cobertura e manutenção:** testes de propriedades para regressões já corrigidas, regras verificadas para avanço e reenvio da fila do tutor, varredura única de traduções órfãs e menos checagens duplicadas da calculadora. A rotação do leitor ganhou um módulo próprio e o portão do main voltou a passar (#405, #409, #411, #412, #414, #420, #446).
- **Dependências:** atualização do Electron, de dependências de compilação, desenvolvimento e execução, das Actions para Node 24 e de seis limites do verificador de tipos (#343, #415, #416, #418, #419).
- **TypeScript:** migração incremental da versão da Mesa, fundo da janela, configuração de inicialização, detecção de objetos simples, intervalo das estatísticas, sinais de fórmula, cronômetro de estudo, caminhos de origem do backup, limites da conversa, detecção do Xournal++ e IDs e anexos de imagem do OpenCode (#422, #428, #431, #434, #435, #443, #445, #451, #452, #459, #460, #465).
- **Portões e testes de janela:** o CI impede novos arquivos JavaScript em `desk/` para orientar código novo a TypeScript. Os testes aguardam o Quadro em tela cheia aceitar cliques e o tutor terminar de conectar antes de abrir o chat lateral pela busca. O hunt de Estatísticas também verifica o cabeçalho **Blocos** (#466, #468, #472, #498).

## 1.4.3

Primeira tela do setup mais limpa e a troca para o instalador terminada também em quem usa uma pasta de runtime própria. Quem tem a 1.4.x recebe pelo **Atualizar**.

### Correções

- **Cor de destaque no setup:** na primeira tela, as opções de cor viram cartões alinhados aos de idioma, em vez de botões soltos (#230).
- **Aviso da troca não cobre o setup:** o aviso de que o atalho antigo traz para o app instalado espera a próxima abertura quando a Summa abre no setup, em vez de cobrir o botão principal (#231).
- **Uma Summa só no Launchpad, com runtime próprio:** no Mac, o app do DMG acha a cópia substituída pelo atalho de `~/Applications` mesmo quando a pasta de runtime foi trocada nas configurações, e o `npm run update` dessa cópia não recria o atalho (#232).

## 1.4.2

Uma Summa só depois de trocar para o instalador. Quem tem a 1.4.1 recebe pelo **Atualizar**.

### Correções

- **O atalho antigo abre a Summa instalada:** depois de **Instalar a versão para…**, o atalho antigo (Dock, Iniciar ou menu) abre o app instalado em vez de uma segunda Summa com os mesmos estudos. Na primeira abertura do app instalado, um aviso diz que dá para trocar o atalho. Rodar `npm start` no clone continua rodando o código (#215, #218).
- **Uma Summa só no Launchpad:** no Mac, o app do DMG apaga o atalho antigo de `~/Applications` que apontava para a cópia substituída. Quem já tinha trocado pela 1.4.1 também é atendido: basta atualizar as duas cópias (#216, #219).
- **Atualização em andamento:** se uma atualização já está rodando, a Summa avisa que reabre sozinha quando ela terminar, em vez de pedir para apagar um arquivo de trava (#213).
- **Backup:** o registro da troca para o instalador fica fora do backup, porque vale só para esta máquina (#217).

## 1.4.1

Janela mais limpa no Windows e no Linux, menus traduzidos e um caminho do zip para o instalador. Quem tem a 1.4.0 recebe pelo **Atualizar**.

### Melhorias

- **Abas na barra de título (Windows e Linux):** a janela deixa de ter faixas de título e de menu acima das abas. Minimizar, maximizar e fechar ficam na própria faixa das abas, que também arrasta a janela, como no macOS. O menu da Summa (Summa, Editar, Estudar, Visualizar e Ajuda) abre pelo novo botão **≡** à esquerda das abas ou com a tecla **Alt** sozinha. Para voltar à moldura do sistema, abra a Summa com `SUMMA_SYSTEM_TITLEBAR=1` (#202, #205, #209).
- **Do zip para o instalador:** quem instalou pelo zip ou roda pelo código vê no **Sobre** a opção de trocar para o instalador do sistema (`.exe` no Windows, DMG no Mac com Apple Silicon, AppImage no Linux). A Summa baixa e confere o instalador, abre a versão instalada com as mesmas pastas de estudo e fecha a do zip; a pasta do zip precisa continuar onde está (#196).
- **Cabeçalho do tutor:** a barra da conversa tem a mesma altura das barras dos leitores, e a linha do contexto fica logo abaixo dela (#206).

### Correções

- **Menus em português no Windows e no Linux:** Sair da Summa, Desfazer, Refazer, Recortar, Copiar, Colar, Selecionar tudo, Recarregar e Tela cheia apareciam em inglês mesmo com a interface em português (#200).

## 1.4.0

Instaladores para Windows, macOS e Linux, com atualização pelo app, e melhorias no plano e nas buscas. Quem tem a 1.3.x recebe pelo **Atualizar**, inclusive quem instalou pelo zip.

### Novidades

- **Instalador do Windows:** o `Summa-Setup-X.Y.Z.exe` instala sem administrador, Node nem terminal. A instalação pelo `.exe` também se atualiza pelo botão **Atualizar**, com o instalador conferido pela assinatura e pelo hash da release (#120).
- **Instaladores do macOS e Linux:** no Mac, abra o `Summa-X.Y.Z.dmg` e arraste a Summa para Aplicativos; no Linux, dê permissão de execução ao `Summa-X.Y.Z-x86_64.AppImage` e abra. Os dois recebem atualizações pelo **Atualizar**, sem Node, npm nem clone, preservando seus estudos. No Mac, a primeira abertura ainda precisa de **Abrir Mesmo Assim** nos ajustes de segurança (#148, #149).
- **Menus do macOS:** Ocultar Summa (⌘H), Ocultar Outros (⌥⌘H), Mostrar Tudo e o menu **Janela**, com Minimizar (⌘M), Zoom e as janelas abertas (#122).

### Melhorias

- **Plano de estudo:** tarefas longas aparecem em mais de uma linha, a referência ao PDF vira um botão para abrir a página e as ações ficam junto da tarefa. As setas que não podem mover a tarefa ficam desativadas; ao mover, o foco continua numa ação disponível (#167, #183).
- **Atalhos no Windows e Linux:** as dicas mostram Ctrl, Shift e Enter, em vez dos símbolos do Mac (#137).
- **Respostas não lidas no Windows:** o ícone da Summa na barra de tarefas mostra a contagem de respostas novas (#139).
- **Xournal++ no Linux:** a Summa encontra o programa instalado sem exigir que você configure o caminho; ações de abertura indisponíveis deixam de aparecer (#138).
- **Sobre e ícone:** os instaladores não mostram mais o Node do sistema como requisito para atualizar; no Linux, as janelas de abertura usam o ícone compacto do app (#150, #161).
- **Busca no PDF:** apagar o campo limpa na hora a contagem e os destaques da página (#193).
- **Sessões:** depois de marcar ou desmarcar **Favorito**, o foco continua no botão, e o teclado segue dali (#191).
- **Plano na barra:** o botão **Plano** tem o tamanho de letra, a altura e o ícone das abas **Caderno** e **GeoGebra** ao lado (#197).
- **Pasta de dados:** a primeira abertura respeita a pasta Documentos do sistema, inclusive OneDrive no Windows e `Documentos` no Linux (#136).

### Correções

- **Atualização no Linux:** `npm run update` lê a mesma configuração e usa a mesma trava do app, inclusive com `XDG_CONFIG_HOME` e `runtimePath` personalizados (#121).
- **Atualização por AppImage:** downloads interrompidos são limpos. Se a versão nova não abrir, a anterior é restaurada e a Summa continua aberta com o motivo (#154, #164).
- **Atualização no macOS:** uma interrupção na troca do app não deixa a instalação sem poder abrir. Falhas da troca continuam com o motivo original depois de reiniciar, e os avisos seguem o idioma da interface (#151, #155, #166).
- **Atualização já em andamento:** abrir a Summa de novo não apaga o download nem o resultado da atualização que está rodando. Falhas ao iniciar o instalador ou esperar a versão nova aparecem no idioma escolhido (#163, #165).
- **Instalação e remoção no Windows:** dois instaladores, ou o instalador e o desinstalador, não mexem na mesma instalação ao mesmo tempo. Falha ao migrar uma instalação de desenvolvimento preserva a anterior; o instalador pede para fechar a Summa logo no começo, e o desinstalador permite tentar de novo depois de fechá-la (#140, #156, #157, #170).
- **Plano sem perder edições:** tarefas, anotações e rascunhos de mensagem editados logo antes de fechar a Summa são salvos. O plano atualiza as opções de ligar ao PDF ao abrir, fecha com Esc e não cria tarefa ao confirmar um caractere com um teclado de composição (#168, #178, #184, #186).
- **Teclados de composição:** confirmar um caractere com Enter no seletor de material não abre o PDF destacado, e nas janelas da aba **Livre** (**Montar PDF**, renomear sessão e **Criar matéria**) não envia o formulário antes da hora (#189, #190).
- **Notas do PDF:** editar uma nota, fechar as notas e reabri-las com outro PDF aberto não muda mais a nota de PDF nem de página ao salvar. Uma nota salva em outra página aparece mesmo com o filtro de página ligado, e um filtro que ficou sem notas volta a **Todas** (#192, #194).
- **Seletor de material:** Tab e Shift+Tab fecham a lista em vez de deixá-la aberta sobre o leitor (#195).
- **Busca de estudos:** PDFs com o mesmo nome em subpastas abrem o arquivo certo; renomear uma matéria atualiza a busca, e o nome da matéria não aparece repetido no resultado (#172, #173, #175).
- **Busca das Configurações:** corrigir uma busca sem resultados volta a mostrar a seção encontrada; a busca também encontra títulos de grupos e botões como **Adicionar matéria** (#177, #185).
- **Leitores recolhidos:** abrir uma referência pelo plano, pela busca ou pelos favoritos torna o leitor visível de novo (#169).
- **Modo mini:** ao voltar à Mesa depois de desconectar um monitor, a janela reaparece numa tela disponível (#174).
- **Nome de matéria:** uma matéria chamada `constructor` não impede mais a abertura da Summa (#176).
- **Conferir no macOS:** o primeiro uso pede a permissão de Gravação de Tela; iniciar pelo código recompila o helper visual quando necessário (#123).
- **Importação e backup entre sistemas:** favoritos, leitores e referências a materiais voltam a apontar para os arquivos locais ao trazer dados de outro sistema (#124, #132). Pacotes com arquivos que colidem por maiúsculas/minúsculas são recusados antes da gravação (#126). Um pacote importado não consegue mais autorizar um caderno `.xopp` de fora da matéria pelo `resume.json` (#181).
- **Backup no Windows:** a criação do backup fecha os arquivos de conferência antes de concluir a pasta, evitando falhas de acesso negado (#152).
- **Conferir no Windows:** captura a instância escolhida, funciona com caminhos acentuados e renderiza só a janela escolhida, sem copiar janelas que a encobrem. Se a renderização falhar, avisa em vez de capturar a tela (#127, #129, #131).
- **Imagens da conversa:** nomes com `#` ou `%` e URLs `file:///C:/…` no Windows voltam a abrir (#128, #130).
- **Xournal++ no Linux:** abre o executável configurado diretamente, sem tratá-lo como um arquivo para abrir em outro programa (#133).
- **OpenCode no Windows:** encontra instalações disponíveis só no PATH e mostra comandos de login executáveis no PowerShell, inclusive `.cmd` e caminhos com espaços (#134, #135).
- **Instalação do OpenCode:** no Windows, funciona mesmo quando o `tar` do Git aparece primeiro no PATH; se a extração falhar, o aviso mostra o erro real (#153, #162).

### Desenvolvimento

- **Ferramentas e release:** `npm run dev` tem recarga imediata do renderer; build e preview testam o bundle, e `npm start` segue abrindo o fonte. A checagem de tipos cobre o projeto inteiro. A preparação da release confere produto e versão dos instaladores; dependências, testes e caminhos internos foram atualizados e simplificados (#125, #140, #142–#147, #158–#160, #171, #179, #182). A triagem automática de issues só busca no repositório da Summa (#180).

## 1.3.3

Melhoria na integração com o Ambitus. Quem tem a 1.3.0, a 1.3.1 ou a 1.3.2 recebe pelo **Atualizar**.

- **Só o trecho:** com o Ambitus, o tutor recebe só o trecho da página que você está vendo (ou a seleção), e não a página inteira. Isso continua valendo depois de recarregar a Summa.
- **Vários trechos:** dois trechos da mesma página viram dois cartões.
- **Só a página:** dá para mandar a página do Ambitus ao tutor sem escrever nada, como já dava com uma imagem.

## 1.3.2

Um plano de estudo dentro da Summa e o envio só com imagem. Quem tem a 1.3.0 ou a 1.3.1 recebe pelo **Atualizar**.

- **Plano de estudo:** o botão **Plano**, na barra de cima ao lado de Caderno e GeoGebra, mostra a tarefa de agora. As tarefas se editam no próprio texto (Enter cria a próxima), podem ser ligadas ao PDF e à página abertos e reabertas com **abrir**, ou desligadas do PDF. No fim fica um bloco de **Anotações** livre. Cada matéria tem o seu plano.
- **Só imagem:** dá para mandar uma imagem ao tutor sem escrever nada; ele responde a partir dela. Vale no tutor e no chat lateral, e a exportação da conversa mostra só a imagem.
- **Ensaio do Windows:** o teste de atualização no Windows parte das versões do Summa.

## 1.3.1

Correções. Quem tem a 1.3.0 recebe pelo **Atualizar**.

- **Resposta duplicada:** a resposta do tutor não aparece mais duas vezes no mesmo balão quando o modelo pensa antes de responder.
- **Página preta do Ambitus:** a página e a tinta que o Ambitus manda chegam ao tutor sobre fundo branco, e não mais pretas.
- **Página do Ambitus no tutor:** a página que o Ambitus envia vai direto para a pergunta do tutor principal, com o campo em foco. O chat lateral continua lá para quem quiser usar.

## 1.3.0

A Mesa virou **Summa**, ganhou casa nova e chegou ao Windows com instalador. A escrita à mão do Ambitus entra na conversa, o tutor cabe numa janela pequena e a leitura ficou mais perto de você. Quem instalou pelo zip recebe tudo pelo **Atualizar**; só quem clonou o mesa-de-estudos reinstala uma vez pelo Summa.

### Antes de atualizar

- **Nome e repositório novos:** a Mesa de Estudos agora é **Summa**, com a integral a pincel como logo, em grafite e violeta, e vive em `github.com/FariaDev/summa`. Matérias, PDFs, caderno e progresso ficam onde estão.
- **Quem instalou pelo clone do mesa-de-estudos** precisa baixar e instalar de novo a partir do Summa para continuar recebendo atualizações. Não apague a pasta antiga: seus dados podem estar nela, e a Summa continua lendo de lá. O aviso está na release 1.3.0 do mesa-de-estudos, porque o clone antigo não recebe esta versão.
- **Acento:** ficam só **Grafite** e **Violeta**; azul, verde, laranja e rosa saem. Quem usava um deles volta ao Grafite.

### Novidades

- **Summa no Windows:** `npm run install-app` instala por usuário em `%LOCALAPPDATA%\Programs\Summa`, com atalho no menu Iniciar, ícone próprio, entrada em "Aplicativos instalados" e desinstalação. Sem admin e sem mexer no PATH.
- **Logo e identidade novas:** a integral a pincel ao lado do nome, no ícone, na janela, no Guia e na página do celular. O nome é o mesmo nas duas línguas: **Summa**.
- **Ponte com o Ambitus:** com a Summa aberta, o Ambitus manda a página escrita à mão e recebe o texto de volta para a busca do caderno. Para ligar, use **Configurações → Recursos da mesa → Buscar também na escrita à mão** e um modelo pago com visão.
- **Página do Ambitus no chat:** a página aberta no Ambitus vira uma imagem de verdade na bandeja de anexos; o **Conferir** pede a página atual ao Ambitus, e o chat lateral também recebe a página, agora com clipe, bandeja e colar imagem.
- **Modo mini do tutor:** a conversa numa janela de 360×480, sempre por cima, para acompanhar a resolução no Xournal++ sem trocar de janela.
- **Chat lateral solto:** o botão **Trazer de volta à Mesa** e a faixa trazem a janela solta do chat de volta à coluna, e ela se comporta como o chat preso.
- **Sessão nova lembra o modelo:** a próxima sessão já vem com o último modelo e esforço usados.
- **Seletor de material:** os PDFs aparecem agrupados por subpasta (capítulos), com busca.
- **Busca na conversa:** **⌘F** (`Ctrl+F` no Windows) procura no PDF focado ou na conversa, e a conversa acompanha a resposta ao vivo.
- **Marcas no PDF:** o tutor pode circular, destacar e apontar trechos na leitura do PDF; as marcas ficam no histórico e na exportação.
- **Nota sugerida:** o tutor sugere a nota e só grava depois de **Guardar**; o cartão oferece **Descartar**.
- **Estatísticas:** intervalo personalizado no painel.
- **Ações do Anexar:** o clique direito fixa até duas ações na fileira da caixa de mensagem.
- **Sem internet:** o indicador e o Sobre mostram quando não há conexão.
- **Aviso de compactação:** quando o OpenCode compacta a conversa sozinho, a Summa avisa.
- **Conversa mais leve:** os anexos saem do arquivo da conversa, e o caderno do tutor fica guardado por conversa e vira chip na bolha.

### Melhorias

- **Instalação mais clara:** os textos batem com as versões reais (Node 22, OpenCode 2.2.7); no Windows, o setup explica a falta do Visual C++ Redistributable.
- **Atualização:** a instalação por zip registra a origem e se atualiza pelo zip; no Windows, a atualização espera os processos do Electron; o app instalado avisa que usa o runtime do clone.
- **Janela:** a Summa volta para a tela quando o monitor é desconectado; em janela baixa, o painel Contexto e a fala da primeira abertura continuam inteiros.
- **Primeira abertura:** fonte maior e a cena acompanha a altura. O passeio **Como funciona** para no primeiro clique ou tecla e não recomeça sozinho; os nomes das cores de acento aparecem inteiros; o resumo da pasta mostra o total de PDFs e a subpasta quando dois têm o mesmo nome.
- **Diagnóstico:** antes da primeira abertura, o `npm run doctor` marca como pendente o que só existe depois dela, em vez de dar erro.
- **Conferir no Linux:** com o Ambitus conectado, o Conferir pede a página pela ponte também no Linux.
- **Tutor:** o MCP da Summa religa sozinho quando cai no meio da sessão; a atividade aparece no ponto em que o tutor a enviou; a prévia sem erro publica o quadro na hora; o `ler_pdf` responde dentro do prazo.
- **OpenCode 2.2.7** e **Claude Code 2.1.325** testados; Node mínimo 22.
- **Relatar um problema:** sai do Mais opções do tutor para o menu **Ajustes**, a paleta e o rodapé do Guia, e continua montando o relatório limpo.
- **Ícone:** no macOS com ícones tingidos ou transparentes, o Dock e o ⌘Tab mostram o ícone do pacote, que o sistema tinge como os outros; e o desinstalador do Windows recusa com a Summa aberta.

### Correções

- **Fila:** o × e o Limpar mantêm o foco; a fila recuperada de uma entrega incerta não fica presa.
- **Busca:** o resultado não sai da vista depois do reflow.
- **Backup:** a restauração recusa o que a captura exclui, e a cópia própria do OpenCode fica fora do backup.
- **GeoGebra:** a sonda mantém uma cadeia só ao reabrir.
- **Exportação:** o nome do PDF no alt da conversa exportada é escapado.
- **OpenCode:** a conversa guarda a chamada da atividade antes de religar; o caminho no PowerShell só usa caracteres seguros e o comando permitido não aceita operadores de shell.
- **Updater:** sem manifesto, o updater não deriva a lista do disco; a instalação por zip leva o manifesto; o clone sujo é recusado com a contagem de arquivos e o Sobre explica.
- **Importação:** a prévia mostra a transcrição do pacote.
- **Setup:** lê o `opencodePath` do `config.json`; o doctor usa o diretório de dados da plataforma.
- **Notas:** o teto de três sugestões vale na sugestão, não no clique **Guardar**.
- **Modelo:** o seletor para no pé do cabeçalho do tutor.
- **Caderno no Windows:** quando o Xournal++ é um `.cmd`, a página é lida pelo `cmd.exe` em vez de falhar.

### O que ainda falta

- Quem instalou pelo clone do mesa-de-estudos precisa reinstalar uma vez pelo Summa.
- A leitura da escrita à mão no Ambitus precisa de um modelo pago com visão e fica desligada por padrão.
- No Windows, a instalação e a primeira conversa foram provadas numa conta limpa; o uso do dia a dia ainda foi testado à mão só no macOS.
- O instalador do Windows começa por `npm run install-app` num clone: ainda não há instalador gráfico para quem não tem Node.

Para quem já usa: **Sobre → Atualizar e reiniciar**. Quem clonou o mesa-de-estudos: reinstale pelo Summa.

## 1.2.0

A conversa pode ocupar a tela inteira, o login do OpenCode agora acontece dentro da Mesa e a leitura ficou do seu jeito. Nada precisa ser configurado de novo.

### Novidades

- **Chat na tela inteira:** o botão no cabeçalho do tutor, ou `⌘⇧E` (`Ctrl+Shift+E` no Windows), esconde as referências e centra a conversa. Ao voltar, PDF, página e zoom continuam como estavam.
- **Entrar na conta pelo app:** na primeira abertura e em Configurações → Pastas e programas, escolha o provedor e entre pelo navegador ou com a chave. O tutor religa sem reiniciar a Mesa.
- **Continuar conversa antiga com contexto:** a sessão antiga ganha **Continuar no OpenCode com o contexto**, sem reescrever o histórico.
- **Leitura do seu jeito:** em Configurações → Aparência e avisos, escolha o tamanho e a largura do texto do chat e o tom **Suave** da página escura do PDF. O texto vale na hora no tutor e no chat lateral.

### Melhorias

- **OpenCode já instalado:** a Mesa agora encontra a instalação feita por outros meios, como bun ou npm, e deixa você escolher o programa se ainda não achar.
- **PDF mais difícil:** o tutor gira, recorta e amplia a página antes de ler.
- **Anexo na fila:** colar ou soltar uma imagem durante a resposta entra na fila, como o texto.
- **Conversas longas:** o histórico e as fórmulas aparecem mais rápido; quando o espaço aperta, a conversa antiga perde a imagem antes do texto.
- **Caixa de mensagem:** o resumo do contexto foi para **Mais opções** e o campo do tutor fica fixo em três linhas.
- **Sobre:** mostra de onde o app se atualiza — Release oficial ou pasta de desenvolvimento.
- **Inglês:** os textos foram revisados e a busca, o copiar e os avisos acompanham a troca de idioma na hora.

### Correções

- **Limite do modelo grátis:** o aviso agora explica o que aconteceu e oferece a saída certa, uma vez só.
- **Relatar um problema:** o relato vai para o repositório público e volta a funcionar com o OpenCode 2 ou mais novo.
- **Links:** links `https` na resposta abrem pelo diálogo da Mesa, que mostra o destino.
- **Sessões:** **Parar** funciona do Enviar até o fim da resposta, conectar não bloqueia Ajustes, matéria e sessão, e uma sessão recusada não fica presa em “conectando”.
- **Erros do tutor:** fechou sozinho, login ou credencial aparecem em linguagem clara, e enviar sem rede avisa que falta conexão.
- **Primeira mensagem:** não aparece de novo no fim da resposta.
- **Citar:** o cursor volta para o fim da caixa de mensagem.
- **Zoom:** os atalhos valem para o leitor em que você está, sem mexer no outro.
- **Backup e GeoGebra:** uma falha no backup não é marcada como backup feito, e o GeoGebra não restaura duas vezes ao reabrir a aba.
- **Recuperação e atualização:** se a Mesa fechar no meio de uma resposta, você perde no máximo os últimos 8 segundos dela; a atualização não instala uma versão mais antiga nem deixa cópia para trás quando é recusada.

### O que ainda falta

- É preciso o OpenCode 2 ou mais novo.
- No macOS com ícones em preto e branco, o ícone da Mesa fica colorido enquanto ela está aberta.
- No Windows, esta versão passou só por testes automáticos.

Para quem já usa: **Sobre → Atualizar e reiniciar**.

## 1.1.0

A Mesa ganhou cara nova e o tutor agora funciona pelo OpenCode. Seus estudos continuam onde estavam.

### Antes de atualizar

- **O tutor passa a usar o OpenCode**, no lugar do Pi e do Claude Code. A Mesa instala o programa para você. Depois, é só entrar na conta do modelo que você usa, uma vez só. As contas do Pi não vêm junto.
- **Matérias, PDFs, caderno e progresso ficam como estão.** As sessões antigas continuam abertas para leitura; para seguir o assunto, comece uma sessão nova.
- **No macOS**, o sistema pode pedir de novo a permissão de Gravação de Tela para o Conferir.

### Novidades

- **Luminária:** o novo ícone do app, que acompanha a sua cor de acento enquanto a Mesa está aberta. Quando o tutor pensa, a luminária aparece acesa na conversa.
- **Primeira abertura:** a luz da luminária acende aos poucos a cada passo, e a configuração inicial ficou mais direta, com o detalhe no Guia.
- **Quiz e perguntas em cartões:** o tutor pergunta sem prender a conversa.
- **Cartões de revisão propostos pelo tutor:** só entram no caderno depois que você aprova.
- **PDF solto na conversa:** anexe um PDF e o tutor consegue ler.
- **Modelo padrão:** escolha qual modelo já vem em cada sessão nova.
- **Fila de mensagens:** uma mensagem na fila pode interromper o tutor e ser enviada na hora.

### Melhorias

- **Menos texto na tela:** configurações, diálogos e estados vazios ficaram mais enxutos, e as explicações foram para o Guia.
- **Caixa de mensagem nova:** encostada na coluna, com menos controles, e alinhada entre o tutor e o chat lateral.
- **Visual:** cinzas neutros, novas superfícies e o texto da conversa maior e mais espaçado.
- **Conversa:** segue a resposta até o fim sem puxar quem rolou para cima, e os desenhos em SVG do tutor aparecem como figura.
- **Leitor de PDF:** navegação por páginas e numeração impressa nas Configurações.

### Segurança

- **Atualizações assinadas:** a Mesa só aplica uma versão com assinatura válida e confere o arquivo antes de instalar.
- **Tutor só com as ferramentas da Mesa:** ele não roda comandos no seu computador nem usa as ferramentas nativas do motor.
- **Links de atividade:** mostram o destino antes de abrir o navegador.
- **Pacote de estudo:** agora leva as conversas do OpenCode, e uma sessão do Pi importada não volta retomável com histórico de terceiros.

### O que ainda falta

- Quem instalou o OpenCode por `bun` ou `npm` pode ver o aviso de que ele não está instalado.
- No macOS com ícones em preto e branco, o ícone da Mesa fica colorido enquanto ela está aberta.
- É preciso o OpenCode 2 ou mais novo.
- No Windows, esta versão passou só por testes automáticos.

Para quem já usa: **Sobre → Atualizar e reiniciar**.
