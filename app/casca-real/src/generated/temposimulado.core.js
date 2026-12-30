// GERADO de core/temposimulado.bend por `bun core/build.mjs` — não editar à mão.
// core/temposimulado.bend
function cmp_new(a, b) {
  return { $: a < b ? "LT" : a === b ? "EQ" : "GT" };
}
function nat_chk(n) {
  if (n > 281474976710655) {
    throw "bend: a Nat past the largest immediate 2^48-1";
  }
  return n;
}
function nat_in(n) {
  if (!Number.isInteger(n) || n < 0 || n > 2 ** 53) {
    throw "bend: expected a Nat host number: an integer from 0 to 2^53";
  }
  return n;
}
function char_len(s, at = 0) {
  return s[at] === "\uDC00" ? 4 : s.codePointAt(at) > 65535 ? 2 : 1;
}
function string_contains(s, p) {
  for (let at = 0;at <= s.length; at += char_len(s, at)) {
    if (s.startsWith(p, at)) {
      return true;
    }
  }
  return false;
}
function str_in(s) {
  return s.replace(/\p{Cs}/gu, "�");
}
function run_loop(r) {
  while (r !== null && typeof r === "object" && r.$ === "$JMP") {
    r = r.f(r.x);
  }
  return r;
}
function run_lib(f, n) {
  return (...a) => a.length < n ? run_lib((...b) => f(...a, ...b), n - a.length) : run_loop(f(...a));
}
var $0eff = Object.create(null);
var io_file_append = new Set;
function $livros_podeLerAntesDoLimite(_depois_0, _resposta_0, _tentou_0) {
  if (!_depois_0) {
    if (_resposta_0) {
      if (_tentou_0) {
        return true;
      } else {
        return false;
      }
    } else {
      return true;
    }
  } else {
    return false;
  }
}
function $livros_podeLer(_pagina_0, _leuAte_0, _resposta_0, _tentou_0) {
  const _limite_0 = _leuAte_0["pagina"];
  return $livros_podeLerAntesDoLimite(_pagina_0 > _limite_0, _resposta_0, _tentou_0);
}
function $livros_respostaVisivel(_tentativas_0) {
  return _tentativas_0 > 0;
}
function $livros_podeLerResposta(_pagina_0, _leuAte_0, _tentativas_0) {
  return $livros_podeLer(_pagina_0, _leuAte_0, true, $$livros_respostaVisivel(_tentativas_0));
}
function $livros_podePedirDica(_dicas_0) {
  return _dicas_0 < 3;
}
function $livros_aceitaDica(_dicas_0, _dica_0, _resposta_0) {
  return $Bool_and($$livros_podePedirDica(_dicas_0), $$Bool_not(string_contains(_dica_0, _resposta_0)));
}
function $livros_revisaExercicio(_errou_0, _viu_0, _dicas_0) {
  const _x_0 = $$Bool_not($$livros_podePedirDica(_dicas_0));
  const _x_1 = _viu_0 || _x_0;
  return _errou_0 || _x_1;
}
function $livros_depois_posicao(_p_0, _q_0, _s_0, _t_0) {
  const _x_0 = _p_0 > _q_0;
  const _x_1 = $$Bool_and(_p_0 === _q_0, _s_0 > _t_0);
  return _x_0 || _x_1;
}
function $livros_depois(_novo_0, _anterior_0) {
  const _p_0 = _novo_0["pagina"];
  const _s_0 = _novo_0["passo"];
  const _q_0 = _anterior_0["pagina"];
  const _t_0 = _anterior_0["passo"];
  return $livros_depois_posicao(_p_0, _q_0, _s_0, _t_0);
}
function $livros_avancar_quando(_muda_0, _anterior_0, _novo_0) {
  if (_muda_0) {
    return _novo_0;
  } else {
    return _anterior_0;
  }
}
function $livros_avancar(_anterior_0, _novo_0) {
  return $livros_avancar_quando($$livros_depois(_novo_0, _anterior_0), _anterior_0, _novo_0);
}
function $livros_pontoDoChip(_exibido_0) {
  return _exibido_0;
}
function $livros_portaoDaSecao(_alem_0, _fim_0, _alvo_0) {
  if (_alem_0) {
    return _fim_0;
  } else {
    return _alvo_0;
  }
}
function $livros_revelarNaSecao(_pendente_0, _fim_0, _alvo_0) {
  if (_pendente_0) {
    return $livros_portaoDaSecao($$livros_depois(_alvo_0, _fim_0), _fim_0, _alvo_0);
  } else {
    return _alvo_0;
  }
}
function $livros_quizPendente(_gerando_0, _pronta_0, _falhou_0) {
  const _x_0 = _pronta_0 || _falhou_0;
  return _gerando_0 || _x_0;
}
function $livros_revisaSecao(_resultado_0) {
  if (_resultado_0.$ === "Secao.Acerto") {
    return false;
  } else {
    return true;
  }
}
function $livros_maiorDeDois_quando(_a_0, _b_0, _aMaior_0) {
  if (_aMaior_0) {
    return _a_0;
  } else {
    return _b_0;
  }
}
function $livros_maiorDeDois(_a_0, _b_0) {
  return $livros_maiorDeDois_quando(_a_0, _b_0, _a_0 >= _b_0);
}
function $livros_maiorGrupo(_menos_0, _zero_0, _mais_0) {
  return $livros_maiorDeDois(_menos_0, $$livros_maiorDeDois(_zero_0, _mais_0));
}
function $livros_triplo(_n_0) {
  const _x_0 = _n_0 + _n_0 >>> 0;
  return _n_0 + _x_0 >>> 0;
}
function $livros_deslocamentoUnico(_menos_0, _zero_0, _mais_0, _verificaveis_0) {
  const _x_0 = $$livros_maiorGrupo(_menos_0, _zero_0, _mais_0);
  const _x_1 = $$livros_triplo($$livros_maiorGrupo(_menos_0, _zero_0, _mais_0));
  const _x_2 = _verificaveis_0 + _verificaveis_0 >>> 0;
  const _x_3 = _verificaveis_0 === 0;
  const _x_4 = $$Bool_and(_x_0 >= 3, _x_1 >= _x_2);
  return _x_3 || _x_4;
}
function $livros_paginasOrdenadas_depois(_paginas_0, _h_0) {
  if (_paginas_0.$ === "Nil") {
    return true;
  } else {
    const _n_0 = _paginas_0["head"];
    const _resto_0 = _paginas_0["tail"];
    return $Bool_and(_h_0 <= _n_0, $$livros_paginasOrdenadas_depois(_resto_0, _n_0));
  }
}
function $livros_paginasOrdenadas(_paginas_0) {
  if (_paginas_0.$ === "Nil") {
    return true;
  } else {
    const _h_0 = _paginas_0["head"];
    const _t_0 = _paginas_0["tail"];
    return $livros_paginasOrdenadas_depois(_t_0, _h_0);
  }
}
function $rodadasemdicas_tentativas(_rodada_0) {
  if (_rodada_0.$ === "Rodada.Entregue") {
    return 1;
  } else if (_rodada_0.$ === "Rodada.Tentando") {
    return 0;
  } else {
    return 0;
  }
}
function $rodadasemdicas_gabaritoPermitido(_rodada_0) {
  return $livros_respostaVisivel($$rodadasemdicas_tentativas(_rodada_0));
}
function $rodadasemdicas_entregar(_rodada_0, _capturaValida_0) {
  if (_rodada_0.$ === "Rodada.Tentando") {
    if (_capturaValida_0) {
      return { $: "Rodada.Entregue" };
    } else {
      return { $: "Rodada.Tentando" };
    }
  } else {
    return _rodada_0;
  }
}
function $rodadasemdicas_recusaMensagem(_rodada_0) {
  if (_rodada_0.$ === "Rodada.Tentando") {
    return true;
  } else if (_rodada_0.$ === "Rodada.Entregue") {
    return false;
  } else {
    return false;
  }
}
function $escolhe(_sim_0, _a_0, _b_0) {
  if (_sim_0) {
    return _a_0;
  } else {
    return _b_0;
  }
}
function $vale(_total_0, _questao_0, _em_0, _desde_0, _resta_0) {
  return $Bool_and($$Nat_is_le(_questao_0, _total_0), $$Bool_and($$Nat_is_le(_desde_0, _em_0), $$Nat_is_le(_em_0 < _desde_0 ? 0 : _em_0 - _desde_0, _resta_0)));
}
function $gasta(_valeu_0, _em_0, _desde_0) {
  return $escolhe(_valeu_0, _em_0 < _desde_0 ? 0 : _em_0 - _desde_0, 0);
}
function $linha(_marcas_0, _total_0, _desde_0, _dono_0, _resta_0) {
  if (_marcas_0.$ === "Nil") {
    return { $: "Con", head: { $: "Trecho", dono: _dono_0, dura: _resta_0 }, tail: { $: "Nil" } };
  } else {
    const _t_0 = _marcas_0["head"];
    const _questao_0 = _t_0["questao"];
    const _em_0 = _t_0["em"];
    const _resto_0 = _marcas_0["tail"];
    const _x_0 = $$gasta($$vale(_total_0, _questao_0, _em_0, _desde_0, _resta_0), _em_0, _desde_0);
    return { $: "Con", head: { $: "Trecho", dono: _dono_0, dura: $$gasta($$vale(_total_0, _questao_0, _em_0, _desde_0, _resta_0), _em_0, _desde_0) }, tail: $$linha(_resto_0, _total_0, $$escolhe($$vale(_total_0, _questao_0, _em_0, _desde_0, _resta_0), _em_0, _desde_0), $$escolhe($$vale(_total_0, _questao_0, _em_0, _desde_0, _resta_0), _questao_0, _dono_0), _resta_0 < _x_0 ? 0 : _resta_0 - _x_0) };
  }
}
function $trechos(_marcas_0, _total_0, _inicio_0, _fim_0) {
  return $linha(_marcas_0, _total_0, _inicio_0, 0, _fim_0 < _inicio_0 ? 0 : _fim_0 - _inicio_0);
}
function $tempo(_questao_0, _linhaDoTempo_0) {
  if (_linhaDoTempo_0.$ === "Nil") {
    return 0;
  } else {
    const _t_0 = _linhaDoTempo_0["head"];
    const _dono_0 = _t_0["dono"];
    const _dura_0 = _t_0["dura"];
    const _resto_0 = _linhaDoTempo_0["tail"];
    const _x_0 = $$escolhe($$Nat_is_eq(_questao_0, _dono_0), _dura_0, 0);
    const _x_1 = $$tempo(_questao_0, _resto_0);
    return nat_chk(_x_0 + _x_1);
  }
}
function $atual_de($0, $1) {
  for (;; ) {
    {
      const _linhaDoTempo_0 = $0;
      const _dono_0 = $1;
      if (_linhaDoTempo_0.$ === "Nil") {
        return _dono_0;
      } else {
        const _t_0 = _linhaDoTempo_0["head"];
        const _outro_0 = _t_0["dono"];
        const _resto_0 = _linhaDoTempo_0["tail"];
        $0 = _resto_0;
        $1 = _outro_0;
        continue;
      }
    }
  }
}
function $atual(_linhaDoTempo_0) {
  return $atual_de(_linhaDoTempo_0, 0);
}
function $ate(_rodada_0, _entrega_0, _agora_0) {
  if (_rodada_0.$ === "Rodada.Tentando") {
    return _agora_0;
  } else if (_rodada_0.$ === "Rodada.Entregue") {
    return _entrega_0;
  } else {
    return _entrega_0;
  }
}
function $limpas_passo(_marca_0, _resto_0, _valeu_0) {
  if (_valeu_0) {
    return { $: "Con", head: _marca_0, tail: _resto_0 };
  } else {
    return _resto_0;
  }
}
function $limpas(_marcas_0, _total_0, _desde_0, _resta_0, _novas_0) {
  if (_marcas_0.$ === "Nil") {
    return _novas_0;
  } else {
    const _t_0 = _marcas_0["head"];
    const _questao_0 = _t_0["questao"];
    const _em_0 = _t_0["em"];
    const _resto_0 = _marcas_0["tail"];
    const _x_0 = $$gasta($$vale(_total_0, _questao_0, _em_0, _desde_0, _resta_0), _em_0, _desde_0);
    return $limpas_passo({ $: "Marca", questao: _questao_0, em: _em_0 }, $$limpas(_resto_0, _total_0, $$escolhe($$vale(_total_0, _questao_0, _em_0, _desde_0, _resta_0), _em_0, _desde_0), _resta_0 < _x_0 ? 0 : _resta_0 - _x_0, _novas_0), $$vale(_total_0, _questao_0, _em_0, _desde_0, _resta_0));
  }
}
function $alterna(_questao_0, _contando_0) {
  return $escolhe($$Nat_is_eq(_questao_0, _contando_0), 0, _questao_0);
}
function $tocar(_rodada_0, _marcas_0, _total_0, _inicio_0, _questao_0, _agora_0) {
  if (_rodada_0.$ === "Rodada.Tentando") {
    return $limpas(_marcas_0, _total_0, _inicio_0, _agora_0 < _inicio_0 ? 0 : _agora_0 - _inicio_0, { $: "Con", head: { $: "Marca", questao: $$alterna(_questao_0, $$atual($$trechos(_marcas_0, _total_0, _inicio_0, _agora_0))), em: _agora_0 }, tail: { $: "Nil" } });
  } else if (_rodada_0.$ === "Rodada.Entregue") {
    return _marcas_0;
  } else {
    return _marcas_0;
  }
}
function $Bool_and(_a_0, _b_0) {
  if (!_a_0) {
    return false;
  } else {
    return _b_0;
  }
}
function $Bool_not(_b_0) {
  if (!_b_0) {
    return true;
  } else {
    return false;
  }
}
function $Nat_is_le(_a_0, _b_0) {
  return $Cmp_is_le(cmp_new(_a_0, _b_0));
}
function $Nat_is_eq(_a_0, _b_0) {
  return $Cmp_is_eq(cmp_new(_a_0, _b_0));
}
function $Cmp_is_le(_c_0) {
  if (_c_0.$ === "GT") {
    return false;
  } else {
    return true;
  }
}
function $Cmp_is_eq(_c_0) {
  if (_c_0.$ === "EQ") {
    return true;
  } else {
    return false;
  }
}
var $$livros_respostaVisivel = $livros_respostaVisivel;
var $$livros_podePedirDica = $livros_podePedirDica;
var $$Bool_not = $Bool_not;
var $$Bool_and = $Bool_and;
var $$livros_depois = $livros_depois;
var $$livros_maiorDeDois = $livros_maiorDeDois;
var $$livros_maiorGrupo = $livros_maiorGrupo;
var $$livros_triplo = $livros_triplo;
var $$livros_paginasOrdenadas_depois = $livros_paginasOrdenadas_depois;
var $$rodadasemdicas_tentativas = $rodadasemdicas_tentativas;
var $$Nat_is_le = $Nat_is_le;
var $$vale = $vale;
var $$gasta = $gasta;
var $$escolhe = $escolhe;
var $$linha = $linha;
var $$Nat_is_eq = $Nat_is_eq;
var $$tempo = $tempo;
var $$limpas = $limpas;
var $$trechos = $trechos;
var $$atual = $atual;
var $$alterna = $alterna;
var temposimulado_default = {
  "livros:podeLerAntesDoLimite": run_lib((a0, a1, a2) => run_loop($livros_podeLerAntesDoLimite(a0, a1, a2)), 3),
  "livros:podeLer": run_lib((a0, a1, a2, a3) => run_loop($livros_podeLer(a0, a1, a2, a3)), 4),
  "livros:respostaVisivel": run_lib((a0) => run_loop($livros_respostaVisivel(a0)), 1),
  "livros:podeLerResposta": run_lib((a0, a1, a2) => run_loop($livros_podeLerResposta(a0, a1, a2)), 3),
  "livros:podePedirDica": run_lib((a0) => run_loop($livros_podePedirDica(a0)), 1),
  "livros:aceitaDica": run_lib((a0, a1, a2) => run_loop($livros_aceitaDica(a0, str_in(a1), str_in(a2))), 3),
  "livros:revisaExercicio": run_lib((a0, a1, a2) => run_loop($livros_revisaExercicio(a0, a1, a2)), 3),
  "livros:depois.posicao": run_lib((a0, a1, a2, a3) => run_loop($livros_depois_posicao(a0, a1, a2, a3)), 4),
  "livros:depois": run_lib((a0, a1) => run_loop($livros_depois(a0, a1)), 2),
  "livros:avancar.quando": run_lib((a0, a1, a2) => run_loop($livros_avancar_quando(a0, a1, a2)), 3),
  "livros:avancar": run_lib((a0, a1) => run_loop($livros_avancar(a0, a1)), 2),
  "livros:pontoDoChip": run_lib((a0) => run_loop($livros_pontoDoChip(a0)), 1),
  "livros:portaoDaSecao": run_lib((a0, a1, a2) => run_loop($livros_portaoDaSecao(a0, a1, a2)), 3),
  "livros:revelarNaSecao": run_lib((a0, a1, a2) => run_loop($livros_revelarNaSecao(a0, a1, a2)), 3),
  "livros:quizPendente": run_lib((a0, a1, a2) => run_loop($livros_quizPendente(a0, a1, a2)), 3),
  "livros:revisaSecao": run_lib((a0) => run_loop($livros_revisaSecao(a0)), 1),
  "livros:maiorDeDois.quando": run_lib((a0, a1, a2) => run_loop($livros_maiorDeDois_quando(a0, a1, a2)), 3),
  "livros:maiorDeDois": run_lib((a0, a1) => run_loop($livros_maiorDeDois(a0, a1)), 2),
  "livros:maiorGrupo": run_lib((a0, a1, a2) => run_loop($livros_maiorGrupo(a0, a1, a2)), 3),
  "livros:triplo": run_lib((a0) => run_loop($livros_triplo(a0)), 1),
  "livros:deslocamentoUnico": run_lib((a0, a1, a2, a3) => run_loop($livros_deslocamentoUnico(a0, a1, a2, a3)), 4),
  "livros:paginasOrdenadas.depois": run_lib((a0, a1) => run_loop($livros_paginasOrdenadas_depois(a0, a1)), 2),
  "livros:paginasOrdenadas": run_lib((a0) => run_loop($livros_paginasOrdenadas(a0)), 1),
  "rodadasemdicas:tentativas": run_lib((a0) => run_loop($rodadasemdicas_tentativas(a0)), 1),
  "rodadasemdicas:gabaritoPermitido": run_lib((a0) => run_loop($rodadasemdicas_gabaritoPermitido(a0)), 1),
  "rodadasemdicas:entregar": run_lib((a0, a1) => run_loop($rodadasemdicas_entregar(a0, a1)), 2),
  "rodadasemdicas:recusaMensagem": run_lib((a0) => run_loop($rodadasemdicas_recusaMensagem(a0)), 1),
  escolhe: run_lib((a0, a1, a2) => run_loop($escolhe(a0, nat_in(a1), nat_in(a2))), 3),
  vale: run_lib((a0, a1, a2, a3, a4) => run_loop($vale(nat_in(a0), nat_in(a1), nat_in(a2), nat_in(a3), nat_in(a4))), 5),
  gasta: run_lib((a0, a1, a2) => run_loop($gasta(a0, nat_in(a1), nat_in(a2))), 3),
  linha: run_lib((a0, a1, a2, a3, a4) => run_loop($linha(a0, nat_in(a1), nat_in(a2), nat_in(a3), nat_in(a4))), 5),
  trechos: run_lib((a0, a1, a2, a3) => run_loop($trechos(a0, nat_in(a1), nat_in(a2), nat_in(a3))), 4),
  tempo: run_lib((a0, a1) => run_loop($tempo(nat_in(a0), a1)), 2),
  "atual.de": run_lib((a0, a1) => run_loop($atual_de(a0, nat_in(a1))), 2),
  atual: run_lib((a0) => run_loop($atual(a0)), 1),
  ate: run_lib((a0, a1, a2) => run_loop($ate(a0, nat_in(a1), nat_in(a2))), 3),
  "limpas.passo": run_lib((a0, a1, a2) => run_loop($limpas_passo(a0, a1, a2)), 3),
  limpas: run_lib((a0, a1, a2, a3, a4) => run_loop($limpas(a0, nat_in(a1), nat_in(a2), nat_in(a3), a4)), 5),
  alterna: run_lib((a0, a1) => run_loop($alterna(nat_in(a0), nat_in(a1))), 2),
  tocar: run_lib((a0, a1, a2, a3, a4, a5) => run_loop($tocar(a0, a1, nat_in(a2), nat_in(a3), nat_in(a4), nat_in(a5))), 6)
};
export {
  temposimulado_default as default
};
