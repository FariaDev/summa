// GERADO de core/rodadasemdicas.bend por `bun core/build.mjs` — não editar à mão.
// core/rodadasemdicas.bend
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
function $livros_abreCapitulo(_nivel1_0, _temTitulo_0, _semProva_0) {
  return $Bool_and(_nivel1_0, $$Bool_and(_temTitulo_0, $$Bool_not(_semProva_0)));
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
function $tentativas(_rodada_0) {
  if (_rodada_0.$ === "Rodada.Entregue") {
    return 1;
  } else if (_rodada_0.$ === "Rodada.Tentando") {
    return 0;
  } else {
    return 0;
  }
}
function $gabaritoPermitido(_rodada_0) {
  return $livros_respostaVisivel($$tentativas(_rodada_0));
}
function $entregar(_rodada_0, _capturaValida_0) {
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
function $recusaMensagem(_rodada_0) {
  if (_rodada_0.$ === "Rodada.Tentando") {
    return true;
  } else if (_rodada_0.$ === "Rodada.Entregue") {
    return false;
  } else {
    return false;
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
var $$livros_respostaVisivel = $livros_respostaVisivel;
var $$livros_podePedirDica = $livros_podePedirDica;
var $$Bool_not = $Bool_not;
var $$Bool_and = $Bool_and;
var $$livros_depois = $livros_depois;
var $$livros_maiorDeDois = $livros_maiorDeDois;
var $$livros_maiorGrupo = $livros_maiorGrupo;
var $$livros_triplo = $livros_triplo;
var $$livros_paginasOrdenadas_depois = $livros_paginasOrdenadas_depois;
var $$tentativas = $tentativas;
var rodadasemdicas_default = {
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
  "livros:abreCapitulo": run_lib((a0, a1, a2) => run_loop($livros_abreCapitulo(a0, a1, a2)), 3),
  "livros:maiorDeDois.quando": run_lib((a0, a1, a2) => run_loop($livros_maiorDeDois_quando(a0, a1, a2)), 3),
  "livros:maiorDeDois": run_lib((a0, a1) => run_loop($livros_maiorDeDois(a0, a1)), 2),
  "livros:maiorGrupo": run_lib((a0, a1, a2) => run_loop($livros_maiorGrupo(a0, a1, a2)), 3),
  "livros:triplo": run_lib((a0) => run_loop($livros_triplo(a0)), 1),
  "livros:deslocamentoUnico": run_lib((a0, a1, a2, a3) => run_loop($livros_deslocamentoUnico(a0, a1, a2, a3)), 4),
  "livros:paginasOrdenadas.depois": run_lib((a0, a1) => run_loop($livros_paginasOrdenadas_depois(a0, a1)), 2),
  "livros:paginasOrdenadas": run_lib((a0) => run_loop($livros_paginasOrdenadas(a0)), 1),
  tentativas: run_lib((a0) => run_loop($tentativas(a0)), 1),
  gabaritoPermitido: run_lib((a0) => run_loop($gabaritoPermitido(a0)), 1),
  entregar: run_lib((a0, a1) => run_loop($entregar(a0, a1)), 2),
  recusaMensagem: run_lib((a0) => run_loop($recusaMensagem(a0)), 1)
};
export {
  rodadasemdicas_default as default
};
