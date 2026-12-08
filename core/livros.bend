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

# O marcador entra no índice quando o título aparece na página de destino (ou
# numa vizinha) ou quando a página não tem texto para conferir (escaneada). Um
# título que a página nega derruba só o marcador; a maioria errada derruba o
# outline inteiro e o índice cai nas seções inferidas pelos títulos (#541).
def manterMarcador(confere: Bool, semTexto: Bool) -> Bool:
  Bool.or(confere, semTexto)

# Maioria ESTRITA: metade errada ainda mantém os certos e descarta só os errados.
def maioriaFalhou(+falhas: U32, total: U32) -> Bool:
  U32.is_gt(U32.add(falhas, falhas), total)

# Par CRUZADO: o título de cada marcador casou na página de destino do outro.
# É a troca de páginas do outline; a página em branco antes do capítulo não
# forma par, porque só um lado casa no destino do outro.
def parCruzado(+destinoA: U32, +casadaA: U32, +destinoB: U32, +casadaB: U32) -> Bool:
  Bool.and(
    Bool.not(U32.is_eq(destinoA, destinoB)),
    Bool.and(U32.is_eq(casadaA, destinoB), U32.is_eq(casadaB, destinoA))
  )
