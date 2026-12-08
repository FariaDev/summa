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

# A regra do outline é conservadora: sem contradição, um grupo só de
# deslocamento (-1, 0 ou +1), pelo menos 3 evidências positivas e as páginas
# resolvidas em ordem não decrescente. Marcador sem casamento é desconhecido;
# só a ocorrência do título numa única página fora da janela (fora do sumário)
# contradiz. Sem verificável (escaneado), o outline fica (#541).
def grupoAtivo.quando(ativo: Bool) -> U32:
  match ativo:
    case True{}:
      (1 : U32)
    case False{}:
      (0 : U32)

def grupoAtivo(n: U32) -> U32:
  grupoAtivo.quando(U32.is_gt(n, 0))

# `menos`/`zero`/`mais` contam os marcadores que casaram por deslocamento.
# `contradicoes` conta os que só aparecem fora da janela (título em outra
# página); `verificaveis` conta os marcadores com página de texto e título
# normalizável. A evidência positiva é no mínimo 3; sem nenhum verificável
# (escaneado), o outline fica, porque não há o que contradizer.
def deslocamentoUnico(+menos: U32, +zero: U32, +mais: U32, contradicoes: U32, verificaveis: U32) -> Bool:
  Bool.and(
    U32.is_eq(contradicoes, 0),
    Bool.and(
      U32.is_le(U32.add(grupoAtivo(menos), U32.add(grupoAtivo(zero), grupoAtivo(mais))), 1),
      Bool.or(U32.is_ge(U32.add(menos, U32.add(zero, mais)), 3), U32.is_eq(verificaveis, 0))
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
