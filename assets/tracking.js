/* ============================================================================
   WiseFit · tracking.js
   ----------------------------------------------------------------------------
   Junta, num lugar só, tudo que a Meta precisa para casar o evento do browser
   (Pixel) com o evento do servidor (CAPI, disparado pelo n8n):

     _fbp .......... cookie de primeira parte que a Meta usa para identificar o
                     navegador. Se não existir, é criado aqui no formato oficial.
     _fbc .......... derivado do ?fbclid= do clique no anúncio. Vive 90 dias.
     event_id ...... o MESMO id vai no Pixel e no payload do webhook. É o que
                     evita o evento ser contado duas vezes (deduplicação).
     user_agent .... lido do browser; o IP o n8n pega da própria requisição.
     UTMs .......... gravados em primeiro toque e mantidos pela sessão.
     dataLayer ..... cada evento também vai para o GTM, já no formato do GA4
                     (select_item, generate_lead, begin_checkout,
                     add_payment_info, subscribe). O GA4 é configurado no GTM.
     ga_client_id .. lido do cookie _ga e enviado no pré-checkout, para o n8n
                     mandar a compra aprovada ao GA4 na mesma sessão/origem.

   O arquivo não assume que o Pixel existe: se o PIXEL_ID não estiver
   preenchido, ele só coleta o contexto e não dispara nada. Nada aqui pode
   quebrar o formulário.
   ========================================================================== */

(function (window, document) {
  'use strict';

  /* ---------------------------------------------------------------------
     CONFIGURAÇÃO — preencher antes de subir
     --------------------------------------------------------------------- */
  var PIXEL_ID = '2180028882621504'; // pixel "Wisefit" (BM Zênite, conta CA - Wisefit). Vazio = Pixel desligado.
  var DIAS_FBC = 90;          // janela de atribuição do clique
  var GA4_ID = 'G-STPR77NZGB'; // fluxo web da propriedade Wisefit (só para ler o cookie da sessão)

  /* --------------------------------------------------------------------- */

  var COOKIE_FBP = '_fbp';
  var COOKIE_FBC = '_fbc';
  var CHAVE_UTM = 'wf_utm';
  var CHAVE_TESTE = 'wf_teste';

  /* ---------- modo teste ----------
     Liga com ?wf_teste=TEST12345 (o código da aba "Testar eventos" da Meta)
     ou ?wf_teste=1. Vale para a aba inteira (LP -> checkout -> status).
     Desliga com ?wf_teste=sair. No modo teste:
       - aparece um painel no canto da tela com cada evento disparado;
       - o GA4 recebe debug_mode (aparece no DebugView);
       - o pré-checkout vai marcado como teste e com o código da Meta, e o
         n8n manda a CAPI com test_event_code (não conta como evento real). */
  function lerModoTeste() {
    var v = new URLSearchParams(location.search).get('wf_teste');
    try {
      if (v === 'sair' || v === '0') { sessionStorage.removeItem(CHAVE_TESTE); return ''; }
      if (v) { sessionStorage.setItem(CHAVE_TESTE, v); return v; }
      return sessionStorage.getItem(CHAVE_TESTE) || '';
    } catch (e) { return v && v !== 'sair' ? v : ''; }
  }
  var modoTeste = lerModoTeste();

  /* ---------- cookies ---------- */

  function lerCookie(nome) {
    var m = document.cookie.match(new RegExp('(^|;\\s*)' + nome + '=([^;]*)'));
    return m ? decodeURIComponent(m[2]) : null;
  }

  function gravarCookie(nome, valor, dias) {
    var d = new Date();
    d.setTime(d.getTime() + dias * 864e5);
    // o domínio fica implícito (host atual); em subdomínio funciona igual
    document.cookie = nome + '=' + encodeURIComponent(valor) +
      ';expires=' + d.toUTCString() + ';path=/;SameSite=Lax' +
      (location.protocol === 'https:' ? ';Secure' : '');
  }

  /* ---------- _fbp e _fbc no formato que a Meta espera ---------- */

  function garantirFbp() {
    var atual = lerCookie(COOKIE_FBP);
    if (atual) return atual;
    // fb.<subdomain_index>.<timestamp_ms>.<numero_aleatorio>
    var valor = 'fb.1.' + Date.now() + '.' + Math.floor(Math.random() * 1e10);
    gravarCookie(COOKIE_FBP, valor, DIAS_FBC);
    return valor;
  }

  function garantirFbc() {
    var q = new URLSearchParams(location.search);
    var fbclid = q.get('fbclid');
    if (fbclid) {
      var valor = 'fb.1.' + Date.now() + '.' + fbclid;
      gravarCookie(COOKIE_FBC, valor, DIAS_FBC);
      return valor;
    }
    return lerCookie(COOKIE_FBC);
  }

  /* ---------- UTMs: primeiro toque vence ---------- */

  var CAMPOS_UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

  function guardarUtms() {
    var q = new URLSearchParams(location.search);
    var daUrl = {};
    var achouAlgo = false;
    CAMPOS_UTM.forEach(function (k) {
      var v = q.get(k);
      if (v) { daUrl[k] = v; achouAlgo = true; }
    });

    var salvo = null;
    try { salvo = JSON.parse(sessionStorage.getItem(CHAVE_UTM) || 'null'); } catch (e) { /* storage bloqueado */ }

    // só sobrescreve se esta visita trouxe UTMs novos
    if (achouAlgo) {
      daUrl.referrer = document.referrer || '';
      daUrl.landing = location.origin + location.pathname;
      try { sessionStorage.setItem(CHAVE_UTM, JSON.stringify(daUrl)); } catch (e) { /* idem */ }
      return daUrl;
    }
    return salvo || { referrer: document.referrer || '', landing: location.origin + location.pathname };
  }

  /* ---------- id de evento para deduplicação Pixel ↔ CAPI ---------- */

  function novoIdEvento() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'wf-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  /* ---------- Pixel ---------- */

  function carregarPixel() {
    if (!PIXEL_ID) return false;
    if (window.fbq) return true;
    /* eslint-disable */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
    n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}
    (window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    window.fbq('init', PIXEL_ID);
    return true;
  }

  /* ---------- contexto completo ---------- */

  var utms = guardarUtms();
  var fbp = garantirFbp();
  var fbc = garantirFbc();

  function contexto() {
    var ctx = {
      fbp: fbp || '',
      fbc: fbc || '',
      user_agent: navigator.userAgent,
      pagina: location.origin + location.pathname,
      url_completa: location.href,
      referrer: utms.referrer || document.referrer || '',
      idioma: navigator.language || '',
      fuso: (Intl.DateTimeFormat().resolvedOptions().timeZone) || ''
    };
    CAMPOS_UTM.forEach(function (k) { ctx[k] = utms[k] || ''; });
    ctx.ga_client_id = gaClientId();
    ctx.ga_session_id = gaSessionId();
    if (modoTeste) {
      ctx.teste = true;
      ctx.test_event_code = /^TEST/i.test(modoTeste) ? modoTeste : '';
    }
    return ctx;
  }

  /* ---------- disparo de evento ---------- */

  /* Histórico dos últimos eventos desta página. Serve para conferir no
     console o que disparou e com que event_id — inclusive com o Pixel
     desligado, quando nada aparece no Gerenciador de Eventos. */
  var historico = [];

  /* ---------- GA4: ids do navegador (cookies do Google tag) ---------- */

  function gaClientId() {
    var v = lerCookie('_ga');                 // GA1.1.123456789.1700000000
    if (!v) return '';
    var p = v.split('.');
    return p.length >= 4 ? p.slice(-2).join('.') : '';
  }

  function gaSessionId() {
    var v = lerCookie('_ga_' + GA4_ID.replace(/^G-/, ''));
    if (!v) return '';                        // GS1.1.1700000000.3... ou GS2.1.s1700000000$o3...
    var m = v.match(/^GS\d\.\d\.s?(\d+)/);
    return m ? m[1] : '';
  }

  /* ---------- GTM: espelho de cada evento no dataLayer ---------- */

  var MAPA_GA4 = {
    ViewContent: 'select_item',
    Lead: 'generate_lead',
    InitiateCheckout: 'begin_checkout',
    AddPaymentInfo: 'add_payment_info',
    Subscribe: 'subscribe'
  };

  function paraDataLayer(nome, dados, id) {
    var ga = MAPA_GA4[nome];
    if (!ga) return;
    var d = dados || {};
    var ids = d.content_ids || [];
    var valor = Number(d.value) || 0;
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ ecommerce: null });   // limpa o objeto do evento anterior
      window.dataLayer.push({
        event: ga,
        debug_mode: modoTeste ? true : undefined,
        event_id: id,
        meta_event: nome,
        ecommerce: {
          currency: d.currency || 'BRL',
          value: valor,
          items: [{
            item_id: ids[0] || '',
            item_name: d.content_name || '',
            item_category: 'Assinatura',
            price: valor,
            quantity: 1
          }]
        }
      });
    } catch (e) { /* nunca derrubar a página por causa do GTM */ }
  }

  function evento(nome, dados, idEvento) {
    var id = idEvento || novoIdEvento();
    historico.push({ evento: nome, event_id: id, dados: dados || {}, em: new Date().toISOString() });
    if (historico.length > 40) historico.shift();
    if (modoTeste) setTimeout(desenharPainel, 0);
    if (window.fbq) {
      try { window.fbq('track', nome, dados || {}, { eventID: id }); } catch (e) { /* nunca derrubar a página por causa do pixel */ }
    }
    paraDataLayer(nome, dados, id);
    return id;
  }

  /* ---------- sobe ---------- */

  /* ---------- painel do modo teste ---------- */

  function desenharPainel() {
    if (!modoTeste || !document.body) return;
    var p = document.getElementById('wf-painel-teste');
    if (!p) {
      p = document.createElement('div');
      p.id = 'wf-painel-teste';
      p.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483647;width:330px;max-height:46vh;overflow:auto;' +
        'background:rgba(2,28,64,.96);color:#fff;font:12px/1.45 ui-monospace,Consolas,monospace;padding:10px 12px;' +
        'border:2px solid #f5c400;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.4)';
      document.body.appendChild(p);
    }
    var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };
    var linhas = historico.slice().reverse().map(function (h) {
      var v = h.dados && h.dados.value != null ? ' · R$ ' + h.dados.value : '';
      return '<div style="border-top:1px solid rgba(255,255,255,.15);padding:4px 0">' +
        '<b>' + esc(h.evento) + '</b> → GA4 <i>' + esc(MAPA_GA4[h.evento] || '-') + '</i>' + esc(v) +
        '<br><span style="opacity:.7">id ' + esc(h.event_id) + ' · ' + esc(h.em.slice(11, 19)) + '</span></div>';
    }).join('');
    p.innerHTML = '<div style="color:#f5c400;font-weight:700">MODO TESTE · ' + esc(modoTeste) + '</div>' +
      '<div>Pixel: ' + (window.fbq && PIXEL_ID ? 'ligado' : 'desligado') +
      ' · GTM: ' + (window.google_tag_manager ? 'ok' : 'carregando') + '</div>' +
      '<div>GA4 client_id: ' + esc(gaClientId() || '(ainda sem cookie)') + '</div>' +
      '<div>UTM: ' + esc([utms.utm_source, utms.utm_campaign].filter(Boolean).join(' / ') || '(nenhuma)') + '</div>' +
      (linhas || '<div style="opacity:.7;padding-top:4px">nenhum evento ainda (PageView vai direto do Pixel)</div>') +
      '<div style="opacity:.6;padding-top:4px">sair: ?wf_teste=sair</div>';
  }

  if (modoTeste) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', desenharPainel);
    else desenharPainel();
    setTimeout(desenharPainel, 2500);   // atualiza GTM/GA4 depois que carregam
  }

  var temPixel = carregarPixel();
  if (temPixel) {
    try { window.fbq('track', 'PageView'); } catch (e) {}
  }

  window.WiseFitTracking = {
    contexto: contexto,
    evento: evento,
    novoIdEvento: novoIdEvento,
    fbp: function () { return fbp || ''; },
    fbc: function () { return fbc || ''; },
    pixelAtivo: function () { return !!window.fbq && !!PIXEL_ID; },
    modoTeste: function () { return modoTeste; },
    historico: function () { return historico.slice(); },
    gaClientId: gaClientId,
    gaSessionId: gaSessionId
  };
})(window, document);
