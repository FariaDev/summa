# Conferência do redesign no porte

Tudo o que abre, aparece ou avisa no app, para nada ficar com a cara antiga. O inventário saiu do `casca.html`, das folhas CSS e do protótipo em 2026-12-22.

**Como marcar.** Uma linha só fecha com captura do app, em claro e escuro, ao lado do quadro do protótipo ou da regra do design system. "Só trocou a cor" não fecha. Os três estados são: *falta*, *ver* (existe, mas ninguém olhou a tela) e *ok*, com o nome da captura.

As 30 linhas do [`redesign-comportamento.md`](../redesign-comportamento.md) e a tabela "Existe hoje e não tem quadro próprio" fecham do mesmo jeito, uma por uma.

## Falhas já confirmadas, das fatias 1 a 7

| Onde | O que falta | Quadro |
| --- | --- | --- |
| Seletor de modelo (tutor e Livros) | O menu é o antigo com cor nova | `Mesa10`, `menu=mo` |
| "Pensando" (`thinking-mark.mjs`) | Ainda é a integral a pincel; o aprovado é a marca nova em movimento | `Movimento12` |
| Foto pelo celular (`#phone-pop`) | Continua menu; devia ser diálogo | `Mesa10`, `dlg=foto` |

## Mesa, tutor e caixa de mensagem (fatias 4 a 7)

| Superfície | Quadro | Estado |
| --- | --- | --- |
| Um PDF, dois PDFs, Minimal, 720 px | `lay=lado`, `lay=min` | ok, capturas das fatias 4 a 7 |
| Tutor recolhido e desligado | `tutor=des` | ok, capturas das fatias 4 a 7 |
| Menu + das abas e "Ver todos" | `menu=abre` | ver |
| Menu ⋯ da folha, sumário, marcas, busca no PDF | `menu=ai`, `am`, `ax` | ver |
| PDF que não abre e soltar arquivo | `pdf=err`, `pdf=solta` | ver |
| Trecho selecionado: Citar e Anotar | regra dos menus | ver |
| Lista de sessões, com os separadores, e sessão antiga só para leitura | `menu=ses` | ver |
| Menu ⋯ do tutor | `menu=mt` | ver |
| Menu do clipe | `menu=cl` | ver |
| "Vai junto", com contexto e Resumir; aviso só perto do limite (nº 12) | `menu=ju` | ver |
| Calculadora | `menu=ca` | ver |
| Tutor ligando, com erro, sem internet e resposta interrompida | `tutor=lig`, `err`, `net`, `ret` | ver |
| Sessão nova e retomada: Continuar ou Sessão nova (nº 8) | `tutor=nova`, `ret` | ver |
| Limite grátis, passividade e fila: uma linha acima da caixa | regra da retomada | ver |
| Passos do tutor, erro no passo e tentar de novo | `tutor=longa` | ver |
| Anexo na caixa, `@` e `/` | regra dos menus | ver |
| Atividade, gráfico e PDF criado, na conversa e em aba | `ver=pec`, `tutor=longa` | ver |
| Livre sem nada aberto: o tutor ocupa a tela (nº 16) | `materia=livre` | ver |
| Modelo de PDF, ajustar imagem, outra janela, matéria nova | `dlg=pdf`, `img`, `jan`, `nov` | ver |
| Remover matéria, encerrar por hoje, marcar com nome, abrir link | `dlg=enc`, regra do diálogo | ver |
| Toast, Desfazer e avisos do sistema | regra do aviso | ver |

## Fatias seguintes

| Fatia | Superfícies | Quadro |
| --- | --- | --- |
| 8 | Conversa à parte em aba e em janela solta, com modelo; tela cheia; janela pequena | `ver=apa`, `cheia=true`, `Mini10` |
| 9 | Caderno vazio, questão, tentativa, nota, anotações, escolha de material, proposta de revisão | `ver=cad` |
| 10 | Plano, menu da tarefa, Estatísticas, prova, nota da prova, prova de treino na Livre | `ver=pla`, `plano=e`, `ver=sim`, `tutor=prova`, `nota` |
| 11 | Estante, livro, exercício, pergunta no livro, página sem texto, importar do arXiv, estante vazia | `ver=liv`, `livro=true` |
| 12 | As nove seções, Efeitos, provedores e modelos grátis, backup e restauração, Guia, atalhos, novidades, relatar, Sobre, atualização na lateral, compartilhar matéria | `ver=cfg&sec=…`, `ver=gui`, `dlg=atu` |
| 13 | ⌘K vazio, com resultado, sem resultado e "Procurar dentro dos PDFs" | `dlg=pal` |
| 14 | Os 30 quadros, com os nove erros de `falha` | `Abertura12` |
| 16 | Página do celular, impressão, ícone no Dock e na janela, GeoGebra, Ambitus, peças antigas, menu do sistema | tokens e marca |

## Em toda tela

- Claro e escuro; português e inglês; 1440, 1024 e 720 px; Lateral e Minimal.
- Vazio, carregando, erro e texto comprido.
- Teclado, foco à vista, Esc e movimento reduzido.
- As sete cores de matéria, uma cor livre e Grafite, ao menos uma vez cada.
