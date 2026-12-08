import Base

type Ponto is Data:
  Ponto{pagina: U32, passo: U32}

def podeLerAntesDoLimite(depois: Bool, resposta: Bool, tentou: Bool) -> Bool:
  match depois resposta tentou:
    case False{} True{} True{}:
      True{}
    case False{} False{} _:
      True{}
    case _ _ _:
      False{}

def podeLer(pagina: U32, leuAte: Ponto, resposta: Bool, tentou: Bool) -> Bool:
  match leuAte:
    case Ponto{limite, _}:
      podeLerAntesDoLimite(U32.is_gt(pagina, limite), resposta, tentou)

def respostaVisivel(tentativas: U32) -> Bool:
  U32.is_gt(tentativas, 0)

def podeLerResposta(pagina: U32, leuAte: Ponto, tentativas: U32) -> Bool:
  podeLer(pagina, leuAte, True{}, respostaVisivel(tentativas))

def podePedirDica(dicas: U32) -> Bool:
  U32.is_lt(dicas, 3)

def aceitaDica(dicas: U32, dica: String, resposta: String) -> Bool:
  Bool.and(podePedirDica(dicas), Bool.not(String.contains(dica, resposta)))

def revisaExercicio(errou: Bool, viu: Bool, dicas: U32) -> Bool:
  Bool.or(errou, Bool.or(viu, Bool.not(podePedirDica(dicas))))

def depois.posicao(+p: U32, +q: U32, s: U32, t: U32) -> Bool:
  Bool.or(U32.is_gt(p, q), Bool.and(U32.is_eq(p, q), U32.is_gt(s, t)))

def depois(novo: Ponto, anterior: Ponto) -> Bool:
  match novo anterior:
    case Ponto{p, s} Ponto{q, t}:
      depois.posicao(p, q, s, t)

def avancar.quando(muda: Bool, anterior: Ponto, novo: Ponto) -> Ponto:
  match muda:
    case True{}:
      novo
    case False{}:
      anterior

def avancar(+anterior: Ponto, +novo: Ponto) -> Ponto:
  avancar.quando(depois(novo, anterior), anterior, novo)

def pontoDoChip(exibido: Ponto) -> Ponto:
  exibido

def portaoDaSecao(alem: Bool, fim: Ponto, alvo: Ponto) -> Ponto:
  match alem:
    case True{}:
      fim
    case False{}:
      alvo

def revelarNaSecao(pendente: Bool, +fim: Ponto, +alvo: Ponto) -> Ponto:
  match pendente:
    case True{}:
      portaoDaSecao(depois(alvo, fim), fim, alvo)
    case False{}:
      alvo

# O quiz está pendente enquanto gera, quando a pergunta chegou ou quando a
# geração falhou: os três estados seguram o leitor no fim da seção (#519).
def quizPendente(gerando: Bool, pronta: Bool, falhou: Bool) -> Bool:
  Bool.or(gerando, Bool.or(pronta, falhou))

type ResultadoSecao is Data:
  Secao.Acerto{}
  Secao.Erro{}
  Secao.Pulo{}

def revisaSecao(resultado: ResultadoSecao) -> Bool:
  match resultado:
    case Secao.Acerto{}:
      False{}
    case _:
      True{}

# Seção sem matéria de prova (gabarito, créditos, índice) não abre capítulo:
# a prova não pode ter o gabarito como matéria, senão a resposta certa aparece
# antes de o aluno responder (#581).
def abreCapitulo(nivel1: Bool, temTitulo: Bool, semProva: Bool) -> Bool:
  Bool.and(nivel1, Bool.and(temTitulo, Bool.not(semProva)))

# A regra do outline é conservadora: as páginas resolvidas não decrescem e o
# maior grupo de casamentos em -1/0/+1 precisa ter 3 marcadores e cobrir 2/3
# dos verificáveis. Um marcador sem casamento, ou casado num deslocamento
# minoritário, é desconhecido e não derruba o outline. Sem verificável
# (escaneado), o outline fica (#541).
def maiorDeDois.quando(a: U32, b: U32, aMaior: Bool) -> U32:
  match aMaior:
    case True{}:
      a
    case False{}:
      b

def maiorDeDois(+a: U32, +b: U32) -> U32:
  maiorDeDois.quando(a, b, U32.is_ge(a, b))

def maiorGrupo(menos: U32, zero: U32, mais: U32) -> U32:
  maiorDeDois(menos, maiorDeDois(zero, mais))

def triplo(+n: U32) -> U32:
  U32.add(n, U32.add(n, n))

# `menos`/`zero`/`mais` contam os marcadores que casaram por deslocamento;
# `verificaveis` conta os marcadores com página de texto e título normalizável.
# O maior grupo é a evidência; os outros deslocamentos ficam como minoria.
def deslocamentoUnico(+menos: U32, +zero: U32, +mais: U32, +verificaveis: U32) -> Bool:
  Bool.or(
    U32.is_eq(verificaveis, 0),
    Bool.and(
      U32.is_ge(maiorGrupo(menos, zero, mais), 3),
      U32.is_ge(triplo(maiorGrupo(menos, zero, mais)), U32.add(verificaveis, verificaveis))
    )
  )

# As páginas resolvidas do outline, na ordem do outline (pai antes do filho),
# nunca podem decrescer. É o invariante que pega troca e rotação de páginas.
def paginasOrdenadas.depois(paginas: List<&2, U32>, h: U32) -> Bool:
  match paginas:
    case Nil{}:
      True{}
    case Con{+n, resto}:
      Bool.and(U32.is_le(h, n), paginasOrdenadas.depois(resto, n))

def paginasOrdenadas(paginas: List<&2, U32>) -> Bool:
  match paginas:
    case Nil{}:
      True{}
    case Con{h, t}:
      paginasOrdenadas.depois(t, h)
