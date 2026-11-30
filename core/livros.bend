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
