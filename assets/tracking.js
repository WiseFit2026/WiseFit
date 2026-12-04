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

   O arquivo não assume que o Pixel existe: se o PIXEL_ID não estiver
   preenchido, ele só coleta o contexto e não dispara nada. Nada aqui pode
   quebrar o formulário.
   ========================================================================== */

(function (window, document) {
  'use strict';

  /* ---------------------------------------------------------------------
     CONFIGURAÇÃO — preencher antes de subir
     --------------------------------------------------------------------- */
  var PIXEL_ID = '';          // ex.: '1234567890123456'. Vazio = Pixel desligado.
  var DIAS_FBC = 90;          // janela de atribuição do clique

  /* --------------------------------------------------------------------- */

  var COOKIE_FBP = '_fbp';
  var COOKIE_FBC = '_fbc';
  var CHAVE_UTM = 'wf_utm';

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
    return ctx;
  }

  /* ---------- disparo de evento ---------- */

  /* Histórico dos últimos eventos desta página. Serve para conferir no
     console o que disparou e com que event_id — inclusive com o Pixel
     desligado, quando nada aparece no Gerenciador de Eventos. */
  var historico = [];

  function evento(nome, dados, idEvento) {
    var id = idEvento || novoIdEvento();
    historico.push({ evento: nome, event_id: id, dados: dados || {}, em: new Date().toISOString() });
    if (historico.length > 40) historico.shift();
    if (window.fbq) {
      try { window.fbq('track', nome, dados || {}, { eventID: id }); } catch (e) { /* nunca derrubar a página por causa do pixel */ }
    }
    return id;
  }

  /* ---------- sobe ---------- */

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
    historico: function () { return historico.slice(); }
  };
})(window, document);
