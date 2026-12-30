//! A página que o celular abre pelo QR code (B.11 phone, DECISÃO D23):
//! porte fiel de `desk/phone-page.cjs` + `phone-look.cjs` + `phone-cast.cjs`
//! da 1.5.3, montada em memória a cada pedido. Os bytes embutidos (fontes,
//! `style.css`, `motion.css`, `phone-page.css` e os catálogos)
//! são os do `casca-real/` byte-fiel via `include_str!`/`include_bytes!` —
//! o renderer não muda; só o servidor que os serve é outro processo.

use std::collections::HashMap;
use std::sync::OnceLock;

const STYLE_CSS: &str = include_str!("../../../casca-real/style.css");
const MOTION_CSS: &str = include_str!("../../../casca-real/src/motion.css");
const PAGE_CSS: &str = include_str!("../../../casca-real/src/phone/phone-page.css");
const LOCALE_PT: &str = include_str!("../../../casca-real/src/locales/pt-BR.json");
const LOCALE_EN: &str = include_str!("../../../casca-real/src/locales/en.json");
const FONTE_INTERFACE: &[u8] = include_bytes!("../../../casca-real/src/fonts/WixMadeforText.woff2");
const FONTE_STIX: &[u8] = include_bytes!("../../../casca-real/src/fonts/phone/STIXTwoText.woff2");
/// `AMBAR` de `src/mascote/trio-art.mjs:19` (o mesmo valor que o `phone-cast.cjs` lê).
const AMBAR: &str = "#e8862a";
/// O símbolo da marca (`marca/simbolo.svg` do redesenho); as cores são da página.
const SIMBOLO: &str = include_str!("../../../casca-real/assets/app-icon/simbolo.svg");
/* O corpo de `createPhotoUploader` (phone-upload.cjs:48-146) transcrito:
   na fiel ele entra na página pelo `toString()`; aqui como constante. */
const UPLOADER_JS: &str = r#"function createPhotoUploader({post, newController, setTimer, clearTimer, limits, on}) {
  const queue = [];
  let done = 0, total = 0, refusal = null, inFlight = null, running = null;

  /* Id do envio: o servidor guarda os aceitos e responde OK de novo em vez de
     emitir a foto duas vezes quando a fila refaz um POST que já chegou (#36).
     `crypto.randomUUID` não existe em página HTTP fora de contexto seguro; os
     bytes aleatórios do `getRandomValues` existem. */
  function newPhotoId() {
    const bytes = new Uint8Array(12);
    const source = typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function' ? crypto : null;
    if (source) source.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  const deadlineMs = (bytes) => Math.min(limits.cap, limits.base + limits.perMb * (bytes / 1048576));
  const endsQueue = (verdict) => verdict.status === 404 || verdict.reason === 'full';

  /* Só erro de rede ou prazo repete; resposta da Mesa, ok ou recusa, não.
     A tentativa repetida leva o mesmo `item.id` (o servidor não duplica a
     foto). `null` quando as duas tentativas falham. */
  async function deliver(item) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = newController();
      inFlight = controller;
      const timer = setTimer(() => controller.abort(), deadlineMs(item.file.size));
      try {
        return await post(item.file, controller.signal, item.id);
      } catch {
        /* rede caiu ou o prazo venceu: a próxima volta tenta de novo */
      } finally {
        clearTimer(timer);
        if (inFlight === controller) inFlight = null;
      }
    }
    return null;
  }

  async function sendQueue() {
    while (queue.length) {
      const item = queue[0];
      on.phase('sending', {done, total, verdict: null});
      const verdict = await deliver(item);
      if (!verdict) {
        on.phase('offline', {done, total, verdict: null});
        return;
      }
      queue.shift();
      if (verdict.ok) {
        done += 1;
        on.sent(item, done, total);
        continue;
      }
      refusal = verdict;
      on.dropped(item, verdict);
      if (endsQueue(verdict)) {
        while (queue.length) on.dropped(queue.shift(), verdict);
      }
    }
    if (total) on.phase(refusal ? 'refused' : 'sent', {done, total, verdict: refusal});
    done = 0;
    total = 0;
    refusal = null;
  }

  /* O `await` faz o `finally` rodar depois de `running` receber a promessa, até
     quando a fila já estava vazia; assim `busy` nunca fica preso em `true`. */
  async function loop() {
    try {
      await sendQueue();
    } finally {
      running = null;
    }
  }

  function drain() {
    if (!running) running = loop();
    return running;
  }

  return {
    enqueue(files) {
      total += files.length;
      for (const file of files) {
        const item = {id: newPhotoId(), file};
        queue.push(item);
        on.added(item);
      }
      return drain();
    },
    resume: () => drain(),
    wake() {
      if (inFlight) inFlight.abort();
      return drain();
    },
    busy: () => running !== null,
  };
}"#;
/* Cortar e digitalizar no celular: não existe na 1.5.3. */
const DIGITALIZAR_JS: &str = include_str!("digitalizar.js");
const REVISAO_JS: &str = include_str!("revisao.js");
const MOVIMENTO_JS: &str = include_str!("movimento.js");
const ENVIOS_JS: &str = include_str!("envios.js");
const LIGACAO_JS: &str = include_str!("ligacao.js");
/* O `SCRIPT` de `phone-page.cjs:88-144`, com `__UPLOADER__` e
   `__LIMITS_JSON__` no lugar das interpolações fiéis. */
const SCRIPT_JS: &str = r#"
const texts=JSON.parse(document.getElementById('texts').textContent);
const $=id=>document.getElementById(id);
const main=document.querySelector('main'),status=$('status'),ready=$('ready'),progress=$('progress'),fillBar=$('bar-fill');
for(const el of document.querySelectorAll('[data-style]'))for(const rule of el.dataset.style.split(';')){const at=rule.indexOf(':');if(at>0)el.style.setProperty(rule.slice(0,at).trim(),rule.slice(at+1).trim());}
const fill=(s,v)=>s.replace(/\{(\w+)\}/g,(m,k)=>k in v?v[k]:m);
const failure={404:texts.gone,413:texts.tooBig,415:texts.wrongType};
function setState(state){
 main.dataset.state=state;
 const more=state!=='start';
 $('camera-text').textContent=more?texts.more:texts.camera;
 $('gallery-text').textContent=more?texts.moreGallery:texts.gallery;
}
function showProgress(text,done,total,{bad=false,busy=false}={}){
 status.textContent=text;status.classList.toggle('bad',bad);progress.classList.toggle('busy',busy);
 ready.textContent=busy&&done?fill(done===1?texts.readyOne:texts.readyOther,{count:done}):'';
 fillBar.style.setProperty('--done',String(total?done/total:0));
}
function verdictText(verdict){return verdict.reason==='full'?texts.full:(failure[verdict.status]||texts.network);}
function showPhase(name,{done,total,verdict}){
 envios.paradas(name==='offline');
 if(name==='offline'){progress.classList.remove('busy');setState('offline');return;}
 if(name==='refused'){if(verdict.status===404)ligacao.fim();showProgress(verdictText(verdict),done,total,{bad:true});return;}
 if(name==='sending'){setState('sending');showProgress(fill(texts.sending,{n:done+1,total}),done,total,{busy:true});return;}
 showProgress(fill(texts.sent,{n:done,total}),done,total);
}
const movimento=criarMovimento();
const uploader=(__UPLOADER__)({
 post:async(file,signal,id)=>{
  /* A foto encolhe na vez dela; o prazo e a volta à página interrompem também essa espera. */
  const body=await new Promise((ready,fail)=>{if(signal.aborted)fail(signal.reason);signal.addEventListener('abort',()=>fail(signal.reason));revisao.leve(file).then(ready);});
  void envios.pintar(file);
  return fetch(location.pathname.replace(/\/$/,'')+'/photo',{method:'POST',body,headers:{'Content-Type':body.type||'application/octet-stream','X-Mesa-Photo-Id':id},signal}).then(async(reply)=>({ok:reply.ok,status:reply.status,reason:reply.ok?'':(await reply.json().catch(()=>({}))).reason}));
 },
 newController:()=>new AbortController(),
 setTimer:(run,ms)=>setTimeout(run,ms),
 clearTimer:(id)=>clearTimeout(id),
 limits:__LIMITS_JSON__,
 on:{added:item=>envios.adicionar(item),sent:item=>envios.chegou(item),dropped:(item,verdict)=>envios.recusada(item,verdictText(verdict)),phase:showPhase},
});
const revisao=criarRevisao({enviar:files=>uploader.enqueue(files),textos:texts,preencher:fill,movimento});
const envios=criarEnvios({textos:texts,preencher:fill,revisao,movimento,enfileirar:files=>uploader.enqueue(files),retomar:()=>uploader.resume()});
/* A matéria aberta na Summa: só o nome e a cor. */
const inicio=JSON.parse($('inicio').textContent);
function showSubject(subject){
 const box=$('subject');
 box.hidden=!subject;
 box.lastElementChild.textContent=subject?subject.name:'';
 const root=document.documentElement;
 for(const tone of ['light','dark'])root.style.setProperty('--subject-'+tone,subject?subject[tone]:'transparent');
 root.style.setProperty('--subject-fill',subject&&subject.fill||'transparent');
 root.toggleAttribute('data-fill',!!(subject&&subject.fill));
}
showSubject(inicio.subject);
function showLink(state){
 const before=main.dataset.link||'';
 if(before===state)return;
 if(state)main.dataset.link=state;else delete main.dataset.link;
 $('notice').textContent=state==='parou'?texts.gone:state?texts.network:'';
 $('notice').hidden=!state;
 if(!state)uploader.resume();
}
const ligacao=criarLigacao({
 versao:inicio.v,materia:showSubject,avisar:showLink,
 pedir:async(v,signal)=>{
  /* A Summa segura o pedido por 20 s; passou muito disso, a rede sumiu. */
  const own=new AbortController(),late=setTimeout(()=>own.abort(),30000);
  signal.addEventListener('abort',()=>own.abort());
  try{
   const reply=await fetch(location.pathname.replace(/\/$/,'')+'/state/'+v,{signal:own.signal,cache:'no-store'});
   return {ok:reply.ok,status:reply.status,...(reply.ok?await reply.json():{})};
  }finally{clearTimeout(late);}
 },
});
for(const input of document.querySelectorAll('input[type=file]'))input.addEventListener('change',()=>{const files=[...input.files];input.value='';revisao.abrir(files);});
$('retry').addEventListener('click',()=>uploader.resume());
/* Voltar à página (desbloqueou, ou o navegador restaurou a aba): o envio que ficou no ar aborta e refaz; a fila parada retoma. */
document.addEventListener('visibilitychange',()=>{if(document.hidden)ligacao.desligar();else{uploader.wake();ligacao.ligar();}});
addEventListener('pageshow',()=>{uploader.wake();ligacao.ligar();});
"#;
const CODIGO_JS: &str = r#"
const texts=JSON.parse(document.getElementById('texts').textContent);
const form=document.getElementById('code-form'),input=document.getElementById('code'),button=form.querySelector('button'),error=document.getElementById('code-error');
let sending=false;
const digits=()=>input.value.replace(/\D/g,'');
function fail(text,invalid){error.textContent=text;input.setAttribute('aria-invalid',invalid?'true':'false');}
/* Colado com espaço, traço ou a palavra junto: ficam os números, em dois grupos. */
input.addEventListener('input',()=>{
 fail('',false);
 if(input.selectionStart!==input.value.length)return;
 const d=digits().slice(0,6);
 input.value=d.length>3?d.slice(0,3)+' '+d.slice(3):d;
});
form.addEventListener('submit',async(event)=>{
 event.preventDefault();
 if(sending)return;
 const code=digits();
 if(code.length!==6){fail(texts.short,true);input.focus();return;}
 sending=true;fail('',false);
 /* Celular que saiu da rede não recusa: sem prazo, o botão ficava mudo. */
 const controller=new AbortController(),late=setTimeout(()=>controller.abort(),8000);
 try{
  const reply=await fetch('/code',{method:'POST',body:code,headers:{'Content-Type':'text/plain'},cache:'no-store',signal:controller.signal});
  if(reply.ok){location.replace((await reply.json()).path);return;}
  if(reply.status===403){input.value='';fail(texts.wrong,true);input.focus();}
  else if(reply.status===429){input.value='';fail(texts.locked,true);input.disabled=button.disabled=true;}
  else fail(texts.offline,false);
 }catch{fail(texts.offline,false);}
 finally{clearTimeout(late);}
 sending=false;
});
"#;
/* `JSON.stringify(UPLOAD_LIMITS)` de `phone-upload.cjs:19`. */
const LIMITS_JSON: &str = "{\"base\":20000,\"perMb\":1000,\"cap\":60000}";

fn font_css() -> &'static str {
    static CSS: OnceLock<String> = OnceLock::new();
    CSS.get_or_init(|| {
        let face = |family: &str, weight: &str, bytes: &[u8]| {
            format!(
                "@font-face{{font-family:\"{family}\";font-style:normal;font-weight:{weight};src:url(data:font/woff2;base64,{}) format(\"woff2\");font-display:swap}}",
                crate::base64_codificar(bytes)
            )
        };
        format!(
            "{}{}",
            face("Wix Madefor Text", "400 700", FONTE_INTERFACE),
            face("STIX Two Text", "400", FONTE_STIX)
        )
    })
}

pub fn escape_html(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for c in value.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}

/* ---------- catálogo: os textos da página no idioma da Mesa ---------- */

fn catalogo(lang: &str) -> &'static serde_json::Value {
    static PT: OnceLock<serde_json::Value> = OnceLock::new();
    static EN: OnceLock<serde_json::Value> = OnceLock::new();
    let slot = if lang == "en" { &EN } else { &PT };
    slot.get_or_init(|| {
        let texto = if lang == "en" { LOCALE_EN } else { LOCALE_PT };
        serde_json::from_str(texto).expect("catálogo de locale embutido é JSON válido")
    })
}

/// Texto do catálogo; chave ausente devolve a chave (como o `t` fiel sem
/// correspondência) — todas as `phone.page.*` existem nos dois catálogos.
pub fn texto(lang: &str, chave: &str) -> String {
    match catalogo(lang).get(chave) {
        Some(serde_json::Value::String(s)) => s.clone(),
        _ => chave.to_string(),
    }
}

/// Texto com `{nome}` substituído (uma vez por par, como o `t` fiel).
pub fn texto_com(lang: &str, chave: &str, args: &[(&str, &str)]) -> String {
    let mut out = texto(lang, chave);
    for (nome, valor) in args {
        out = out.replace(&format!("{{{nome}}}"), valor);
    }
    out
}

/// As frases que o script da página troca na hora (`pageTexts` fiel): os
/// nomes entre chaves ficam literais para o JS do celular preencher.
/// O `<` vira `<` escapado, como na fiel (`\\u003c` no JSON embutido).
fn textos_json(lang: &str, max_mb: u64) -> String {
    let mb = max_mb.to_string();
    let pares: [(&str, String); 30] = [
        ("sending", texto_com(lang, "phone.page.sending", &[("n", "{n}"), ("total", "{total}")])),
        ("sent", texto_com(lang, "phone.page.sent", &[("n", "{n}"), ("total", "{total}")])),
        ("readyOne", texto_com(lang, "phone.page.ready.one", &[("count", "{count}")])),
        ("readyOther", texto_com(lang, "phone.page.ready.other", &[("count", "{count}")])),
        ("camera", texto(lang, "phone.page.camera")),
        ("gallery", texto(lang, "phone.page.gallery")),
        ("more", texto(lang, "phone.page.more")),
        ("moreGallery", texto(lang, "phone.page.moreGallery")),
        ("gone", texto(lang, "phone.page.gone")),
        ("tooBig", texto_com(lang, "phone.page.tooBig", &[("mb", &mb)])),
        ("wrongType", texto(lang, "phone.page.wrongType")),
        ("full", texto(lang, "phone.page.full")),
        ("network", texto(lang, "phone.page.network")),
        ("sentAlt", texto_com(lang, "phone.page.sentAlt", &[("n", "{n}")])),
        ("failedAlt", texto(lang, "phone.page.failedAlt")),
        ("sendingAlt", texto(lang, "phone.page.sendingAlt")),
        ("viewTitle", texto(lang, "phone.page.view.title")),
        ("viewSent", texto(lang, "phone.page.view.sent")),
        ("viewSending", texto(lang, "phone.page.view.sending")),
        ("viewFailed", texto(lang, "phone.page.view.failed")),
        ("viewSmall", texto(lang, "phone.page.view.small")),
        ("reviewTitle", texto(lang, "phone.page.review.title")),
        ("reviewOf", texto(lang, "phone.page.review.of")),
        ("sendAll", texto(lang, "phone.page.review.sendAll")),
        ("scan", texto(lang, "phone.page.review.scan")),
        ("adjust", texto(lang, "phone.page.review.adjust")),
        ("cornersTitle", texto(lang, "phone.page.review.corners")),
        ("cornersFound", texto(lang, "phone.page.review.cornersFound")),
        ("cornersHint", texto(lang, "phone.page.review.cornersHint")),
        ("resultAlt", texto(lang, "phone.page.review.resultAlt")),
    ];
    let mut mapa = serde_json::Map::new();
    for (nome, valor) in pares {
        mapa.insert(nome.to_string(), serde_json::Value::String(valor));
    }
    serde_json::Value::Object(mapa).to_string().replace('<', "\\u003c")
}

/* ---------- look: as cores da Mesa na página (phone-look.cjs fiel) ---------- */

const BASE_TOKENS: [(&str, &str); 6] = [
    ("bg", "bg"),
    ("card", "surface"),
    ("fg", "fg"),
    ("muted", "muted"),
    ("line", "border"),
    ("edge", "btn-edge"),
];
/// A base é Grafite; o botão principal leva a cor da matéria (`showSubject`).
const ACENTOS: [&str; 1] = ["graphite"];
const BAD: (&str, &str) = ("#bd1c67", "#e78eaa"); // (light, dark) do mock P1

/// Lê do `style.css` os tons claro/escuro de cada `--nome:light-dark(a,b)`
/// (o `readPalette` fiel; o primeiro com o mesmo nome vence).
pub fn ler_paleta(css: &str) -> HashMap<String, (String, String)> {
    let mut out: HashMap<String, (String, String)> = HashMap::new();
    let bytes = css.as_bytes();
    let mut i = 0usize;
    while i + 1 < bytes.len() {
        if bytes[i] != b'-' || bytes[i + 1] != b'-' {
            i += 1;
            continue;
        }
        let inicio_nome = i + 2;
        let mut j = inicio_nome;
        while j < bytes.len() && (bytes[j].is_ascii_alphanumeric() || bytes[j] == b'_' || bytes[j] == b'-') {
            j += 1;
        }
        if css[j..].starts_with(":light-dark(") {
            let (arg1_opt, depois1) = ler_arg(css, j + ":light-dark(".len());
            if let Some(arg1) = arg1_opt {
                if bytes.get(depois1) == Some(&b',') {
                    let (arg2_opt, depois2) = ler_arg(css, depois1 + 1);
                    if let Some(arg2) = arg2_opt {
                        let nome = &css[inicio_nome..j];
                        out.entry(nome.to_string())
                            .or_insert_with(|| (arg1.trim().to_string(), arg2.trim().to_string()));
                        i = depois2;
                        continue;
                    }
                }
            }
        }
        i = j.max(i + 1);
    }
    out
}

/// Lê um argumento de `light-dark(...)` até a vírgula ou o `)` no nível 0
/// (um nível de parênteses dentro, como `var(--x)`), devolvendo o texto e
/// a posição do delimitador.
fn ler_arg(css: &str, start: usize) -> (Option<String>, usize) {
    let mut profundidade = 0i32;
    let mut i = start;
    for (offset, c) in css[start..].char_indices() {
        let at = start + offset;
        match c {
            '(' => profundidade += 1,
            ')' => {
                if profundidade == 0 {
                    return (Some(css[start..at].to_string()), at);
                }
                profundidade -= 1;
            }
            ',' if profundidade == 0 => {
                return (Some(css[start..at].to_string()), at);
            }
            _ => {}
        }
        i = at + c.len_utf8();
    }
    (None, i)
}

fn tone_vars(palette: &HashMap<String, (String, String)>, accent: &str, dark: bool) -> Result<String, String> {
    let id = if ACENTOS.contains(&accent) { accent } else { "graphite" };
    let tom = |par: &(String, String)| if dark { par.1.clone() } else { par.0.clone() };
    let fill = palette.get(&format!("acc-{id}")).ok_or_else(|| {
        format!(
            "style.css sem --acc-{id}: recebido {} tokens, esperado --acc-<acento>:light-dark(...)",
            palette.len()
        )
    })?;
    let mut vars: Vec<String> = BASE_TOKENS
        .iter()
        .map(|(name, token)| {
            let valor = palette.get(*token).map(|par| tom(par)).unwrap_or_default();
            format!("--{name}:{valor}")
        })
        .collect();
    let on_accent = if dark { "#161616" } else { "#ffffff" };
    let text = palette.get(&format!("acc-{id}-text")).unwrap_or(fill);
    vars.push(format!("--accent:{}", tom(fill)));
    vars.push(format!("--accent-text:{}", tom(text)));
    vars.push(format!("--on-accent:{on_accent}"));
    /* As barras da marca são sempre violeta, como no ícone do app. */
    let marca = palette.get("sub-calc").ok_or("style.css sem --sub-calc; esperado --sub-calc:light-dark(...)")?;
    vars.push(format!("--brand:{}", tom(marca)));
    vars.push(format!("--subject:var(--subject-{})", if dark { "dark" } else { "light" }));
    vars.push(format!("--bad:{}", if dark { BAD.1 } else { BAD.0 }));
    Ok(vars.join(";"))
}

/// Os dois tons da cor de uma figura (`--sub-calc`…); sem figura, o neutro.
pub fn tons_da_figura(figura: &str) -> (String, String) {
    static PALETA: OnceLock<HashMap<String, (String, String)>> = OnceLock::new();
    let paleta = PALETA.get_or_init(|| ler_paleta(STYLE_CSS));
    let figuras = ["calc", "fis", "alg", "geo", "est", "comp", "qui"];
    let nome = if figuras.contains(&figura) { figura } else { "none" };
    paleta
        .get(&format!("sub-{nome}"))
        .cloned()
        .unwrap_or_else(|| ("#303030".to_string(), "#e6e6e6".to_string()))
}

/// A cor do botão principal da figura: o `--fill` do bloco `[data-subject=…]` do
/// `style.css`. Vazio sem figura, e a página fica em Grafite.
pub fn botao_da_figura(figura: &str) -> String {
    STYLE_CSS
        .split_once(&format!("\n[data-subject={figura}]{{"))
        .and_then(|(_, bloco)| bloco.split('}').next())
        .and_then(|bloco| bloco.split("--fill:").nth(1))
        .map(|valor| valor.split(';').next().unwrap_or_default().trim().to_string())
        .filter(|cor| cor.len() == 7 && cor.starts_with('#'))
        .unwrap_or_default()
}

/// CSS do `:root` da página para tema e acento da Mesa (`phoneLookCss` fiel).
/// Tema `light`/`dark` fixa o tom; o resto segue o celular (`auto`).
pub fn phone_look_css(theme: &str, accent: &str) -> Result<String, String> {
    let palette = ler_paleta(STYLE_CSS);
    if theme == "light" || theme == "dark" {
        let dark = theme == "dark";
        Ok(format!(
            ":root{{color-scheme:{theme};{}}}",
            tone_vars(&palette, accent, dark)?
        ))
    } else {
        Ok(format!(
            ":root{{color-scheme:light dark;{}}}@media (prefers-color-scheme:dark){{:root{{{}}}}}",
            tone_vars(&palette, accent, false)?,
            tone_vars(&palette, accent, true)?
        ))
    }
}

/* ---------- cast: movimento, trio e layout (phone-cast.cjs fiel) ---------- */

fn motion_tokens(style_css: &str) -> Result<String, String> {
    let mut found: Vec<String> = Vec::new();
    let mut resto = style_css;
    loop {
        let proximo = ["--t-", "--ease-"]
            .iter()
            .filter_map(|prefixo| resto.find(prefixo).map(|at| (at, *prefixo)))
            .min_by_key(|(at, _)| *at);
        let Some((at, prefixo)) = proximo else { break };
        let depois = &resto[at + prefixo.len()..];
        let Some(fim_nome) = depois
            .find(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '-'))
        else {
            break;
        };
        let ate_ponto = &depois[fim_nome..];
        let Some(fim) = ate_ponto.find(';') else { break };
        found.push(resto[at..at + prefixo.len() + fim_nome + fim + 1].to_string());
        resto = &ate_ponto[fim + 1..];
    }
    if found.is_empty() {
        return Err(
            "style.css sem tokens de movimento: esperado --t-fast:…; e --ease-out:…; no :root (#63)"
                .to_string(),
        );
    }
    Ok(found.concat())
}

fn reduced_motion_rule(motion_css: &str) -> Result<String, String> {
    const ABERTURA: &str = "@media (prefers-reduced-motion:reduce)";
    let Some(inicio) = motion_css.find(ABERTURA) else {
        return Err(
            "motion.css sem @media (prefers-reduced-motion:reduce){:root{…}}: a página do celular não teria como parar o trio"
                .to_string(),
        );
    };
    let mut profundidade = 0i32;
    for (offset, c) in motion_css[inicio..].char_indices() {
        match c {
            '{' => profundidade += 1,
            '}' => {
                profundidade -= 1;
                if profundidade == 0 {
                    let fim = inicio + offset + 1;
                    return Ok(motion_css[inicio..fim].to_string());
                }
            }
            _ => {}
        }
    }
    Err(
        "motion.css sem @media (prefers-reduced-motion:reduce){:root{…}}: a página do celular não teria como parar o trio"
            .to_string(),
    )
}

/// O CSS fixo da página: tokens de movimento, o âmbar e o layout. O
/// `trio.css` da 1.5.3 não entra: a página não desenha mais o mascote.
pub fn phone_cast_css() -> Result<String, String> {
    Ok(format!(
        ":root{{{motion};--amber:{AMBAR}}}{reduced}\n{PAGE_CSS}",
        motion = motion_tokens(STYLE_CSS)?,
        reduced = reduced_motion_rule(MOTION_CSS)?
    ))
}

/* ---------- o HTML (phone-page.cjs fiel) ---------- */

const ICON_CAMERA: &str = "<svg class=\"icon\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z\"/><circle cx=\"12\" cy=\"13\" r=\"3.5\"/></svg>";
const ICON_GALLERY: &str = "<svg class=\"icon\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><circle cx=\"9\" cy=\"9\" r=\"2\"/><path d=\"m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21\"/></svg>";
const ICON_LOCK: &str = "<svg class=\"icon\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"4\" y=\"11\" width=\"16\" height=\"10\" rx=\"2\"/><path d=\"M8 11V7a4 4 0 0 1 8 0v4\"/></svg>";
const ICON_DONE: &str = "<svg class=\"icon\" width=\"12\" height=\"12\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"#fff\" stroke-width=\"3.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path pathLength=\"1\" d=\"M5 12l5 5L20 7\"/></svg>";

fn brand_html() -> String {
    format!(
        "<div class=\"brand\"><span class=\"mark\" aria-hidden=\"true\">{SIMBOLO}</span><span class=\"wordmark\">Summa</span></div>"
    )
}

/// O topo da página que recebe fotos: a marca e a matéria aberta na Summa.
fn topo_html(lang: &str) -> String {
    let materia = format!(
        "<p id=\"subject\" class=\"subject\" aria-live=\"polite\" hidden><i aria-hidden=\"true\"></i><span class=\"sr-only\">{}</span> <span></span></p></div>\n<p id=\"notice\" class=\"notice\" role=\"alert\" hidden></p>",
        escape_html(&texto(lang, "phone.page.subject"))
    );
    brand_html().replacen("</div>", &materia, 1)
}

/// A foto grande, ao tocar numa miniatura (`envios.js`).
fn vista_html(lang: &str) -> String {
    let t = |chave: &str| escape_html(&texto(lang, &format!("phone.page.view.{chave}")));
    format!(
        "<section class=\"view\" aria-labelledby=\"view-title\">\n<div class=\"review-head\"><h2 id=\"view-title\" tabindex=\"-1\"></h2><button id=\"view-close\" class=\"link\" type=\"button\">{}</button></div>\n<div class=\"review-room\"><img id=\"view-photo\" alt=\"\"></div>\n<p id=\"view-status\" role=\"status\"></p>\n<button id=\"view-resend\" class=\"btn primary\" type=\"button\">{}</button>\n</section>",
        t("close"),
        t("resend")
    )
}

fn offline_html(lang: &str) -> String {
    format!(
        "<section class=\"offline\" role=\"alert\">\n<strong>{}</strong>\n<p>{}</p>\n<button id=\"retry\" class=\"btn primary\" type=\"button\">{}</button>\n</section>",
        escape_html(&texto(lang, "phone.page.network")),
        escape_html(&texto(lang, "phone.page.networkHelp")),
        escape_html(&texto(lang, "phone.page.retry"))
    )
}

fn actions_html(lang: &str) -> String {
    format!(
        "<div class=\"actions\">\n<label class=\"btn primary\">{ICON_CAMERA}<span id=\"camera-text\">{}</span><input id=\"camera\" type=\"file\" accept=\"image/*\" capture=\"environment\"></label>\n<label class=\"btn\">{ICON_GALLERY}<span id=\"gallery-text\">{}</span><input id=\"gallery\" type=\"file\" accept=\"image/*\" multiple></label>\n</div>",
        escape_html(&texto(lang, "phone.page.camera")),
        escape_html(&texto(lang, "phone.page.gallery"))
    )
}

/// A revisão da foto: escondida até a pessoa escolher uma (`revisao.js`).
fn revisao_html(lang: &str) -> String {
    let t = |chave: &str| escape_html(&texto(lang, &format!("phone.page.review.{chave}")));
    let cantos: String = ["topLeft", "topRight", "bottomRight", "bottomLeft"]
        .iter()
        .map(|canto| format!("<button class=\"corner\" type=\"button\" aria-label=\"{}\"></button>", t(canto)))
        .collect();
    let botao = |id: &str, classe: &str, chave: &str| {
        format!("<button id=\"review-{id}\" class=\"{classe}\" type=\"button\">{}</button>", t(chave))
    };
    [
        "<section id=\"review\" class=\"review\" data-mode=\"photo\" aria-labelledby=\"review-title\">\n<div class=\"review-head\"><h2 id=\"review-title\" tabindex=\"-1\"></h2>",
        &botao("drop", "link", "drop"),
        "</div>\n<div class=\"review-room\"><div id=\"review-stage\"><canvas id=\"review-view\" role=\"img\" aria-label=\"",
        &t("title"),
        "\"></canvas><svg id=\"review-frame\" preserveAspectRatio=\"none\" aria-hidden=\"true\"><path fill-rule=\"evenodd\"/></svg>",
        &cantos,
        "<canvas id=\"review-loupe\" aria-hidden=\"true\"></canvas></div></div>\n<p id=\"review-hint\" role=\"status\"></p>\n<label class=\"clean\"><span>",
        &t("clean"),
        "</span><input id=\"review-clean\" type=\"checkbox\" role=\"switch\" checked></label>\n<div class=\"review-actions\">",
        &botao("scan", "btn", "scan"),
        &botao("send", "btn primary", "send"),
        &botao("back", "btn", "back"),
        &botao("done", "btn primary", "done"),
        "</div>\n<div class=\"review-links\">",
        &botao("whole", "link", "whole"),
        &botao("original", "link", "original"),
        &botao("all", "link", "sendAll"),
        "</div>\n</section>",
    ]
    .concat()
}

fn tips_html(lang: &str) -> String {
    format!(
        "<section class=\"tips\"><h2>{}</h2><ol>\n<li>{}</li><li>{}</li><li>{}</li>\n</ol></section>",
        escape_html(&texto(lang, "phone.page.tipsTitle")),
        escape_html(&texto(lang, "phone.page.tipFrame")),
        escape_html(&texto(lang, "phone.page.tipLight")),
        escape_html(&texto(lang, "phone.page.tipPage"))
    )
}

fn cabeca(lang: &str, nonce: &str, look_css: &str, cast_css: &str) -> String {
    format!(
        "<!doctype html>\n<html lang=\"{}\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<meta name=\"referrer\" content=\"no-referrer\">\n<title>{}</title>\n<style nonce=\"{}\">{}",
        escape_html(lang),
        escape_html(&texto(lang, "phone.page.title")),
        escape_html(nonce),
        font_css()
    ) + look_css + cast_css + "</style>\n</head>\n"
}

/// A página do link vencido: o caminho tinha a forma da página, mas o token
/// não confere. O host a serve com 404, sem dizer nada sobre o token certo.
pub fn pagina_vencida_html(lang: &str, nonce: &str, look_css: &str, cast_css: &str) -> String {
    format!(
        "{cabeca}<body>\n<main class=\"phone-main\" data-state=\"offline\">\n{brand}\n<h1>{titulo}</h1>\n<section class=\"offline\" role=\"alert\"><strong>{gone}</strong></section>\n</main>\n</body>\n</html>",
        cabeca = cabeca(lang, nonce, look_css, cast_css),
        brand = brand_html(),
        titulo = escape_html(&texto(lang, "phone.page.title")),
        gone = escape_html(&texto(lang, "phone.page.gone"))
    )
}

/// O endereço curto (`GET /`): pede os seis números da janela da Summa e leva
/// à página com o token. Não mostra matéria nem nada da sessão.
pub fn pagina_codigo_html(lang: &str, nonce: &str, look_css: &str, cast_css: &str) -> String {
    let t = |chave: &str| escape_html(&texto(lang, &format!("phone.page.code.{chave}")));
    let avisos = serde_json::json!({
        "wrong": texto(lang, "phone.page.code.wrong"),
        "locked": texto(lang, "phone.page.code.locked"),
        "short": texto(lang, "phone.page.code.short"),
        "offline": texto(lang, "phone.page.code.offline"),
    })
    .to_string()
    .replace('<', "\\u003c");
    format!(
        "{cabeca}<body>\n<main class=\"phone-main code-page\">\n{brand}\n<h1>{titulo}</h1>\n<form id=\"code-form\" class=\"code-form\" novalidate>\n<div class=\"code-field\">\n<input id=\"code\" type=\"text\" inputmode=\"numeric\" autocomplete=\"one-time-code\" aria-label=\"{titulo}\" aria-describedby=\"code-error\" autofocus>\n<p id=\"code-error\" role=\"alert\"></p>\n</div>\n<button class=\"btn primary\" type=\"submit\">{enter}</button>\n</form>\n</main>\n<script id=\"texts\" type=\"application/json\">{avisos}</script>\n<script nonce=\"{nonce}\">{CODIGO_JS}</script>\n</body>\n</html>",
        cabeca = cabeca(lang, nonce, look_css, cast_css),
        brand = brand_html(),
        titulo = t("title"),
        enter = t("enter"),
        nonce = escape_html(nonce),
    )
}

/// HTML da página do celular (`phonePageHtml` fiel).
pub fn pagina_phone_html(
    lang: &str,
    nonce: &str,
    max_mb: u64,
    look_css: &str,
    cast_css: &str,
    inicio: &serde_json::Value,
) -> String {
    let script = [DIGITALIZAR_JS, MOVIMENTO_JS, REVISAO_JS, ENVIOS_JS, LIGACAO_JS, SCRIPT_JS]
        .concat()
        .replace("__LIMITS_JSON__", LIMITS_JSON)
        .replace("__UPLOADER__", UPLOADER_JS);
    format!(
        "{cabeca}<body>\n<main class=\"phone-main\" data-state=\"start\">\n{brand}\n<h1>{titulo}</h1>\n{offline}\n<p class=\"lead\">{lead}</p>\n<div id=\"progress\"><div class=\"progress-line\"><strong id=\"status\" role=\"status\" aria-live=\"polite\"></strong><span id=\"ready\"></span></div><div class=\"bar\" aria-hidden=\"true\"><i id=\"bar-fill\"></i></div></div>\n{actions}\n{tips}\n<h2 class=\"sent-title\" hidden>{sent_title}</h2>\n<p id=\"sent-hint\" class=\"sent-hint\" hidden>{sent_hint}</p>\n<div id=\"sent\" role=\"group\" aria-label=\"{sent_title_esc}\"></div>\n<p class=\"privacy\">{ICON_LOCK}<span>{privacy}</span></p>\n{revisao}\n{vista}\n</main>\n<template id=\"done-mark\">{ICON_DONE}</template>\n<script id=\"texts\" type=\"application/json\">{texts}</script>\n<script id=\"inicio\" type=\"application/json\">{inicio}</script>\n<script nonce=\"{nonce}\">{script}</script>\n</body>\n</html>",
        cabeca = cabeca(lang, nonce, look_css, cast_css),
        brand = topo_html(lang),
        sent_hint = escape_html(&texto(lang, "phone.page.sentHint")),
        vista = vista_html(lang),
        inicio = inicio.to_string().replace('<', "\\u003c"),
        titulo = escape_html(&texto(lang, "phone.page.title")),
        offline = offline_html(lang),
        lead = escape_html(&texto(lang, "phone.page.lead")),
        actions = actions_html(lang),
        tips = tips_html(lang),
        sent_title = escape_html(&texto(lang, "phone.page.sentTitle")),
        sent_title_esc = escape_html(&texto(lang, "phone.page.sentTitle")),
        privacy = escape_html(&texto(lang, "phone.page.privacy")),
        revisao = revisao_html(lang),
        texts = textos_json(lang, max_mb),
        nonce = escape_html(nonce),
        script = script
    )
}

#[cfg(test)]
mod test_pagina {
    use super::{pagina_phone_html, pagina_vencida_html, phone_cast_css, phone_look_css};

    #[test]
    fn pagina_tem_contrato_da_fiel() {
        let look = phone_look_css("dark", "graphite").unwrap();
        assert!(look.starts_with(":root{color-scheme:dark;"), "look: {look}");
        assert!(look.contains("--accent:"), "look com acento: {look}");
        assert!(look.contains("--edge:#606060"), "contorno dos botões: {look}");
        for figura in ["calc", "fis", "alg", "geo", "est", "comp", "qui"] {
            assert_eq!(super::botao_da_figura(figura).len(), 7, "cor do botão de {figura}");
        }
        assert_eq!([super::botao_da_figura(""), super::botao_da_figura("own")], ["", ""]);
        let cast = phone_cast_css().unwrap();
        assert!(cast.contains("--amber:#e8862a"), "cast com âmbar");
        let html = pagina_phone_html("pt-BR", "nonce-teste", 15, &look, &cast, &serde_json::json!({"v": 0, "subject": null}));
        assert!(html.starts_with("<!doctype html>"));
        assert!(html.contains("Foto para a Summa"), "título pt-BR");
        assert!(html.contains("capture=\"environment\""), "botão da câmera");
        assert!(html.contains("viewBox=\"-48 -39 105 89\""), "símbolo novo da marca");
        assert!(look.contains("--brand:#a596e6"), "violeta da marca no escuro: {look}");
        assert!(html.contains("nonce-teste"), "nonce no style/script");
        assert!(html.contains("createPhotoUploader"), "fila de envio embutida");
        assert!(html.contains("\"base\":20000"), "limites do envio");
        assert!(html.contains("id=\"review-stage\"") && html.contains("function acharCantos("), "revisão da foto");
        assert!(!html.contains("phone.page.review"), "texto da revisão sem tradução");
        assert!(html.contains("/photo"), "POST para a rota da foto");
        let vencida = pagina_vencida_html("pt-BR", "n", &look, &cast);
        assert!(vencida.contains("parou de receber fotos"), "gone pt-BR");
        let en = pagina_phone_html("en", "n", 15, &look, &cast, &serde_json::json!({"v": 0, "subject": null}));
        assert!(en.contains("Photo for Summa"), "título en");
    }
}

