// GERADO de core/livros.bend por `bun core/build.mjs` — não editar à mão.
// core/livros.bend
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
function $podeLerAntesDoLimite(_depois_0, _resposta_0, _tentou_0) {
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
function $podeLer(_pagina_0, _leuAte_0, _resposta_0, _tentou_0) {
  const _limite_0 = _leuAte_0["pagina"];
  return $podeLerAntesDoLimite(_pagina_0 > _limite_0, _resposta_0, _tentou_0);
}
function $respostaVisivel(_tentativas_0) {
  return _tentativas_0 > 0;
}
function $podeLerResposta(_pagina_0, _leuAte_0, _tentativas_0) {
  return $podeLer(_pagina_0, _leuAte_0, true, $$respostaVisivel(_tentativas_0));
}
function $podePedirDica(_dicas_0) {
  return _dicas_0 < 3;
}
function $aceitaDica(_dicas_0, _dica_0, _resposta_0) {
  return $Bool_and($$podePedirDica(_dicas_0), $$Bool_not(string_contains(_dica_0, _resposta_0)));
}
function $revisaExercicio(_errou_0, _viu_0, _dicas_0) {
  const _x_0 = $$Bool_not($$podePedirDica(_dicas_0));
  const _x_1 = _viu_0 || _x_0;
  return _errou_0 || _x_1;
}
function $depois_posicao(_p_0, _q_0, _s_0, _t_0) {
  const _x_0 = _p_0 > _q_0;
  const _x_1 = $$Bool_and(_p_0 === _q_0, _s_0 > _t_0);
  return _x_0 || _x_1;
}
function $depois(_novo_0, _anterior_0) {
  const _p_0 = _novo_0["pagina"];
  const _s_0 = _novo_0["passo"];
  const _q_0 = _anterior_0["pagina"];
  const _t_0 = _anterior_0["passo"];
  return $depois_posicao(_p_0, _q_0, _s_0, _t_0);
}
function $avancar_quando(_muda_0, _anterior_0, _novo_0) {
  if (_muda_0) {
    return _novo_0;
  } else {
    return _anterior_0;
  }
}
function $avancar(_anterior_0, _novo_0) {
  return $avancar_quando($$depois(_novo_0, _anterior_0), _anterior_0, _novo_0);
}
function $pontoDoChip(_exibido_0) {
  return _exibido_0;
}
function $portaoDaSecao(_alem_0, _fim_0, _alvo_0) {
  if (_alem_0) {
    return _fim_0;
  } else {
    return _alvo_0;
  }
}
function $revelarNaSecao(_pendente_0, _fim_0, _alvo_0) {
  if (_pendente_0) {
    return $portaoDaSecao($$depois(_alvo_0, _fim_0), _fim_0, _alvo_0);
  } else {
    return _alvo_0;
  }
}
function $quizPendente(_gerando_0, _pronta_0, _falhou_0) {
  const _x_0 = _pronta_0 || _falhou_0;
  return _gerando_0 || _x_0;
}
function $revisaSecao(_resultado_0) {
  if (_resultado_0.$ === "Secao.Acerto") {
    return false;
  } else {
    return true;
  }
}
function $grupoAtivo_quando(_ativo_0) {
  if (_ativo_0) {
    return 1;
  } else {
    return 0;
  }
}
function $grupoAtivo(_n_0) {
  return $grupoAtivo_quando(_n_0 > 0);
}
function $deslocamentoUnico(_menos_0, _zero_0, _mais_0, _contradicoes_0, _verificaveis_0) {
  const _x_0 = $$grupoAtivo(_zero_0);
  const _x_1 = $$grupoAtivo(_mais_0);
  const _x_2 = $$grupoAtivo(_menos_0);
  const _x_3 = _x_0 + _x_1 >>> 0;
  const _x_4 = _x_2 + _x_3 >>> 0;
  const _x_5 = _zero_0 + _mais_0 >>> 0;
  const _x_6 = _menos_0 + _x_5 >>> 0;
  const _x_7 = _x_6 >= 3;
  const _x_8 = _verificaveis_0 === 0;
  return $Bool_and(_contradicoes_0 === 0, $$Bool_and(_x_4 <= 1, _x_7 || _x_8));
}
function $paginasOrdenadas_depois(_paginas_0, _h_0) {
  if (_paginas_0.$ === "Nil") {
    return true;
  } else {
    const _n_0 = _paginas_0["head"];
    const _resto_0 = _paginas_0["tail"];
    return $Bool_and(_h_0 <= _n_0, $$paginasOrdenadas_depois(_resto_0, _n_0));
  }
}
function $paginasOrdenadas(_paginas_0) {
  if (_paginas_0.$ === "Nil") {
    return true;
  } else {
    const _h_0 = _paginas_0["head"];
    const _t_0 = _paginas_0["tail"];
    return $paginasOrdenadas_depois(_t_0, _h_0);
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
var $$respostaVisivel = $respostaVisivel;
var $$podePedirDica = $podePedirDica;
var $$Bool_not = $Bool_not;
var $$Bool_and = $Bool_and;
var $$depois = $depois;
var $$grupoAtivo = $grupoAtivo;
var $$paginasOrdenadas_depois = $paginasOrdenadas_depois;
var livros_default = {
  podeLerAntesDoLimite: run_lib((a0, a1, a2) => run_loop($podeLerAntesDoLimite(a0, a1, a2)), 3),
  podeLer: run_lib((a0, a1, a2, a3) => run_loop($podeLer(a0, a1, a2, a3)), 4),
  respostaVisivel: run_lib((a0) => run_loop($respostaVisivel(a0)), 1),
  podeLerResposta: run_lib((a0, a1, a2) => run_loop($podeLerResposta(a0, a1, a2)), 3),
  podePedirDica: run_lib((a0) => run_loop($podePedirDica(a0)), 1),
  aceitaDica: run_lib((a0, a1, a2) => run_loop($aceitaDica(a0, str_in(a1), str_in(a2))), 3),
  revisaExercicio: run_lib((a0, a1, a2) => run_loop($revisaExercicio(a0, a1, a2)), 3),
  "depois.posicao": run_lib((a0, a1, a2, a3) => run_loop($depois_posicao(a0, a1, a2, a3)), 4),
  depois: run_lib((a0, a1) => run_loop($depois(a0, a1)), 2),
  "avancar.quando": run_lib((a0, a1, a2) => run_loop($avancar_quando(a0, a1, a2)), 3),
  avancar: run_lib((a0, a1) => run_loop($avancar(a0, a1)), 2),
  pontoDoChip: run_lib((a0) => run_loop($pontoDoChip(a0)), 1),
  portaoDaSecao: run_lib((a0, a1, a2) => run_loop($portaoDaSecao(a0, a1, a2)), 3),
  revelarNaSecao: run_lib((a0, a1, a2) => run_loop($revelarNaSecao(a0, a1, a2)), 3),
  quizPendente: run_lib((a0, a1, a2) => run_loop($quizPendente(a0, a1, a2)), 3),
  revisaSecao: run_lib((a0) => run_loop($revisaSecao(a0)), 1),
  "grupoAtivo.quando": run_lib((a0) => run_loop($grupoAtivo_quando(a0)), 1),
  grupoAtivo: run_lib((a0) => run_loop($grupoAtivo(a0)), 1),
  deslocamentoUnico: run_lib((a0, a1, a2, a3, a4) => run_loop($deslocamentoUnico(a0, a1, a2, a3, a4)), 5),
  "paginasOrdenadas.depois": run_lib((a0, a1) => run_loop($paginasOrdenadas_depois(a0, a1)), 2),
  paginasOrdenadas: run_lib((a0) => run_loop($paginasOrdenadas(a0)), 1)
};
export {
  livros_default as default
};
