/* ============================================================================
   WiseFit · suporte.js
   ----------------------------------------------------------------------------
   Botão flutuante de WhatsApp para suporte, usado no checkout e na página de
   obrigado. Ao clicar, abre uma janelinha com cara de conversa do WhatsApp
   que pergunta nome, e-mail, WhatsApp e o assunto, grava o contato no banco
   (mesma tabela do pré-checkout, tipo = 'suporte', via n8n) e abre o WhatsApp
   real com a mensagem pronta.

   Não dispara Lead na Meta: o contato de suporte vai por um webhook próprio
   (/webhook/suporte-compuwise), separado do pré-checkout.
   ========================================================================== */

(function (window, document) {
  'use strict';

  var NUMERO = '5511944407838';
  var WEBHOOK = 'https://n8n.growthmidias.com.br/webhook/suporte-compuwise';
  var RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var RE_UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  var LOGO_WPP = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16.04 3C8.86 3 3.03 8.82 3.03 16c0 2.3.6 4.53 1.74 6.5L3 29l6.68-1.75A12.95 12.95 0 0 0 16.04 29C23.2 29 29 23.18 29 16S23.2 3 16.04 3Zm0 23.67c-1.98 0-3.92-.53-5.61-1.53l-.4-.24-3.96 1.04 1.06-3.86-.26-.4a10.62 10.62 0 0 1-1.63-5.68c0-5.9 4.8-10.7 10.8-10.7 5.9 0 10.7 4.8 10.7 10.7 0 5.9-4.8 10.67-10.7 10.67Zm5.87-8c-.32-.16-1.9-.94-2.19-1.04-.3-.11-.51-.16-.73.16-.21.32-.83 1.04-1.02 1.26-.19.21-.38.24-.7.08-.32-.16-1.36-.5-2.58-1.6-.95-.85-1.6-1.9-1.79-2.22-.19-.32-.02-.5.14-.66.15-.14.32-.38.48-.56.16-.19.21-.32.32-.54.1-.21.05-.4-.03-.56-.08-.16-.73-1.76-1-2.4-.26-.63-.53-.55-.73-.56h-.62c-.21 0-.56.08-.86.4-.29.32-1.12 1.1-1.12 2.68 0 1.58 1.15 3.1 1.31 3.32.16.21 2.26 3.45 5.47 4.84.76.33 1.36.53 1.83.68.77.24 1.46.2 2.01.12.61-.09 1.9-.78 2.16-1.53.27-.75.27-1.4.19-1.53-.08-.13-.29-.21-.61-.37Z"/></svg>';
  var ENVIAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.39 10.2 15 12 3.39 13.8z"/></svg>';
  var FECHAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/></svg>';

  var CSS = [
    '.wfs-botao{position:fixed;right:max(18px,env(safe-area-inset-right));bottom:max(18px,env(safe-area-inset-bottom));z-index:9998;',
    'width:60px;height:60px;border:0;border-radius:50%;cursor:pointer;display:grid;place-items:center;color:#fff;',
    'background:#25D366;box-shadow:0 10px 28px rgba(0,0,0,.28),0 0 0 0 rgba(37,211,102,.5);transition:transform .25s,box-shadow .25s;animation:wfs-pulso 2.6s ease-out 1.5s 3}',
    '.wfs-botao:hover{transform:scale(1.07)}',
    '.wfs-botao svg{width:34px;height:34px}',
    '.wfs-botao__dica{position:absolute;right:72px;top:50%;transform:translateY(-50%);white-space:nowrap;pointer-events:none;',
    'background:#fff;color:#111B21;font:600 13px/1 Inter,-apple-system,Segoe UI,Roboto,Arial,sans-serif;padding:9px 12px;border-radius:10px;',
    'box-shadow:0 6px 18px rgba(0,0,0,.18);opacity:0;transition:opacity .25s}',
    '.wfs-botao:hover .wfs-botao__dica,.wfs-botao:focus-visible .wfs-botao__dica{opacity:1}',
    '@keyframes wfs-pulso{0%{box-shadow:0 10px 28px rgba(0,0,0,.28),0 0 0 0 rgba(37,211,102,.55)}70%{box-shadow:0 10px 28px rgba(0,0,0,.28),0 0 0 16px rgba(37,211,102,0)}100%{box-shadow:0 10px 28px rgba(0,0,0,.28),0 0 0 0 rgba(37,211,102,0)}}',
    '.wfs-janela{position:fixed;right:max(18px,env(safe-area-inset-right));bottom:calc(max(18px,env(safe-area-inset-bottom)) + 74px);z-index:9999;',
    'width:min(360px,calc(100vw - 24px));height:min(540px,calc(100svh - 120px));display:flex;flex-direction:column;overflow:hidden;',
    'border-radius:16px;background:#EFEAE2;box-shadow:0 24px 60px rgba(0,0,0,.35);font-family:Inter,-apple-system,Segoe UI,Roboto,Arial,sans-serif;',
    'transform-origin:bottom right;transition:transform .22s,opacity .22s}',
    '.wfs-janela[hidden]{display:flex!important;opacity:0;transform:scale(.92) translateY(10px);pointer-events:none;visibility:hidden}',
    '.wfs-topo{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 14px;background:#008069;color:#fff}',
    '.wfs-avatar{flex:0 0 auto;width:40px;height:40px;border-radius:50%;background:#fff;display:grid;place-items:center;overflow:hidden}',
    '.wfs-avatar img{width:30px;height:auto}',
    '.wfs-quem{flex:1 1 auto;min-width:0;line-height:1.25}',
    '.wfs-quem b{display:block;font-size:15px;font-weight:600}',
    '.wfs-quem span{font-size:12.5px;opacity:.85}',
    '.wfs-fechar{flex:0 0 auto;width:34px;height:34px;border:0;border-radius:50%;background:transparent;color:#fff;cursor:pointer;display:grid;place-items:center}',
    '.wfs-fechar:hover{background:rgba(255,255,255,.14)}',
    '.wfs-fechar svg{width:18px;height:18px}',
    '.wfs-conversa{flex:1 1 auto;overflow-y:auto;padding:14px 12px 8px;display:flex;flex-direction:column;gap:6px;',
    'background-color:#EFEAE2;background-image:radial-gradient(rgba(0,0,0,.035) 1px,transparent 1px);background-size:14px 14px}',
    '.wfs-msg{max-width:84%;padding:7px 10px 8px;border-radius:9px;font-size:14px;line-height:1.4;color:#111B21;box-shadow:0 1px .5px rgba(11,20,26,.13);white-space:pre-line;overflow-wrap:anywhere;animation:wfs-entra .2s ease-out}',
    '.wfs-msg--bot{align-self:flex-start;background:#fff;border-top-left-radius:2px}',
    '.wfs-msg--eu{align-self:flex-end;background:#D9FDD3;border-top-right-radius:2px}',
    '.wfs-msg small{display:block;text-align:right;font-size:10.5px;color:#667781;margin-top:2px}',
    '.wfs-digitando{align-self:flex-start;background:#fff;border-radius:9px;border-top-left-radius:2px;padding:10px 12px;display:flex;gap:4px;box-shadow:0 1px .5px rgba(11,20,26,.13)}',
    '.wfs-digitando i{width:7px;height:7px;border-radius:50%;background:#8696A0;animation:wfs-pula 1.2s infinite}',
    '.wfs-digitando i:nth-child(2){animation-delay:.15s}.wfs-digitando i:nth-child(3){animation-delay:.3s}',
    '@keyframes wfs-pula{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-4px);opacity:1}}',
    '@keyframes wfs-entra{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
    '.wfs-opcoes{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;margin:2px 0 4px}',
    '.wfs-opcoes button{border:1px solid #008069;background:#fff;color:#008069;border-radius:999px;padding:7px 12px;font:600 13px/1.1 inherit;font-family:inherit;cursor:pointer}',
    '.wfs-opcoes button:hover{background:#E7F6F2}',
    '.wfs-ir{align-self:stretch;margin:6px 0 4px;display:flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:999px;',
    'padding:12px 16px;background:#25D366;color:#fff;font:700 15px/1 inherit;font-family:inherit;cursor:pointer;box-shadow:0 6px 16px rgba(37,211,102,.35)}',
    '.wfs-ir:hover{background:#1EBE5A}',
    '.wfs-ir svg{width:22px;height:22px}',
    '.wfs-barra{display:flex;align-items:center;gap:8px;padding:8px 10px;background:#F0F2F5}',
    '.wfs-barra input{flex:1 1 auto;min-width:0;border:0;border-radius:22px;padding:11px 14px;font:15px/1.2 inherit;font-family:inherit;color:#111B21;background:#fff;outline:none}',
    '.wfs-barra input:focus{box-shadow:0 0 0 2px rgba(0,128,105,.35)}',
    '.wfs-barra input:disabled{background:#F7F8FA}',
    '.wfs-barra button{flex:0 0 auto;width:44px;height:44px;border:0;border-radius:50%;background:#008069;color:#fff;cursor:pointer;display:grid;place-items:center}',
    '.wfs-barra button:disabled{background:#8FB8AF;cursor:default}',
    '.wfs-barra button svg{width:20px;height:20px}',
    '.wfs-erro{font-size:12px;color:#C62828;padding:0 14px 6px;background:#F0F2F5;min-height:0}',
    '.wfs-mel{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}',
    '@media (max-width:480px){.wfs-janela{right:12px;left:12px;width:auto;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 70px);height:min(560px,calc(100svh - 100px))}',
    '.wfs-botao{right:max(14px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));width:56px;height:56px}.wfs-botao__dica{display:none}}',
    '@media (prefers-reduced-motion:reduce){.wfs-botao,.wfs-msg,.wfs-janela{animation:none;transition:none}.wfs-digitando i{animation:none}}'
  ].join('');

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function hora() {
    var d = new Date();
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function lerSessao(chave) {
    try { return JSON.parse(sessionStorage.getItem(chave) || 'null'); } catch (e) { return null; }
  }
  function soDigitos(v) { return String(v || '').replace(/\D/g, ''); }
  function mascaraTel(v) {
    var d = soDigitos(v).replace(/^55(?=\d{10,11}$)/, '').slice(0, 11);
    if (d.length <= 2) return d.length ? '(' + d : '';
    if (d.length <= 6) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
    if (d.length <= 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
    return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
  }

  /* o que a página já sabe sobre a pessoa e a compra */
  function contexto() {
    var q = new URLSearchParams(location.search);
    var lead = lerSessao('wf_checkout') || {};
    var ass = lerSessao('wf_assinatura') || {};
    var noStatus = /checkout[-/]status/.test(location.pathname);
    var daUrl = q.get('checkout_id') || '';
    var checkoutId = RE_UUID4.test(daUrl) ? daUrl : (RE_UUID4.test(lead.checkout_id || '') ? lead.checkout_id : '');
    var slug = q.get('p') || location.pathname.replace(/\/+$/, '').split('/').pop() || '';
    var partes = /^(trial|starter|popular|escala)-(mensal|trimestral)$/.test(slug) ? slug.split('-') : [lead.plano || ass.plano || '', lead.periodo || ass.periodo || ''];
    var nomes = { trial: 'Basic', starter: 'Starter', popular: 'Popular', escala: '500' };
    var mesmo = !checkoutId || !lead.checkout_id || lead.checkout_id === checkoutId;
    return {
      pagina: noStatus ? 'obrigado' : 'checkout',
      situacao: noStatus ? (q.get('s') || ass.status || '') : '',
      checkoutId: checkoutId,
      plano: partes[0] || '',
      planoNome: nomes[partes[0]] || '',
      periodo: partes[1] || '',
      nome: mesmo ? (lead.nome || '') : '',
      email: mesmo ? (lead.email || '') : '',
      telefone: mesmo ? (lead.telefone || '') : ''
    };
  }

  function iniciar() {
    if (document.getElementById('wfs-botao')) return;

    var estilo = el('style'); estilo.textContent = CSS; document.head.appendChild(estilo);

    var botao = el('button', 'wfs-botao', LOGO_WPP + '<span class="wfs-botao__dica">Precisa de ajuda? Fale com a gente</span>');
    botao.id = 'wfs-botao'; botao.type = 'button';
    botao.setAttribute('aria-label', 'Falar com o suporte no WhatsApp');
    botao.setAttribute('aria-expanded', 'false');
    botao.setAttribute('aria-controls', 'wfs-janela');

    var janela = el('section', 'wfs-janela');
    janela.id = 'wfs-janela'; janela.hidden = true;
    janela.setAttribute('role', 'dialog');
    janela.setAttribute('aria-label', 'Suporte Wise Fit pelo WhatsApp');
    janela.innerHTML =
      '<header class="wfs-topo">' +
        '<span class="wfs-avatar"><img src="/assets/favicon-32.png" alt="" width="30" height="30"></span>' +
        '<span class="wfs-quem"><b>Suporte Wise Fit</b><span>online · responde em minutos</span></span>' +
        '<button type="button" class="wfs-fechar" aria-label="Fechar">' + FECHAR + '</button>' +
      '</header>' +
      '<div class="wfs-conversa" aria-live="polite"></div>' +
      '<div class="wfs-erro" role="alert"></div>' +
      '<form class="wfs-barra" novalidate>' +
        '<input type="text" class="wfs-mel" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
        '<input type="text" class="wfs-campo" aria-label="Sua resposta" autocomplete="off" disabled>' +
        '<button type="submit" aria-label="Enviar" disabled>' + ENVIAR + '</button>' +
      '</form>';

    document.body.appendChild(janela);
    document.body.appendChild(botao);

    var conversa = janela.querySelector('.wfs-conversa');
    var form = janela.querySelector('.wfs-barra');
    var campo = janela.querySelector('.wfs-campo');
    var enviar = form.querySelector('button');
    var erro = janela.querySelector('.wfs-erro');
    var mel = janela.querySelector('.wfs-mel');

    var ctx = null, dados = {}, etapa = null, iniciou = false;

    function rolar() { conversa.scrollTop = conversa.scrollHeight; }
    function bot(texto) {
      return new Promise(function (ok) {
        var d = el('div', 'wfs-digitando', '<i></i><i></i><i></i>');
        conversa.appendChild(d); rolar();
        setTimeout(function () {
          d.remove();
          conversa.appendChild(el('div', 'wfs-msg wfs-msg--bot', esc(texto) + '<small>' + hora() + '</small>'));
          rolar(); ok();
        }, Math.min(1100, 450 + texto.length * 12));
      });
    }
    function eu(texto) {
      conversa.appendChild(el('div', 'wfs-msg wfs-msg--eu', esc(texto) + '<small>' + hora() + ' ✓✓</small>'));
      rolar();
    }
    function opcoes(lista, aoEscolher) {
      var caixa = el('div', 'wfs-opcoes');
      lista.forEach(function (t) {
        var b = el('button', '', esc(t)); b.type = 'button';
        b.addEventListener('click', function () { caixa.remove(); aoEscolher(t); });
        caixa.appendChild(b);
      });
      conversa.appendChild(caixa); rolar();
    }
    function pedir(qual, tipo, placeholder, valor) {
      etapa = qual;
      erro.textContent = '';
      campo.type = tipo; campo.placeholder = placeholder || 'Digite aqui';
      campo.inputMode = qual === 'telefone' ? 'tel' : (qual === 'email' ? 'email' : 'text');
      campo.autocomplete = ({ nome: 'name', email: 'email', telefone: 'tel' })[qual] || 'off';
      campo.value = valor || '';
      campo.disabled = false; enviar.disabled = false;
      setTimeout(function () { campo.focus(); }, 30);
    }
    function travar() { etapa = null; campo.value = ''; campo.placeholder = ''; campo.disabled = true; enviar.disabled = true; }

    var ASSUNTOS = ['Dúvida sobre o pagamento', 'Dúvida sobre os planos', 'Problema para acessar', 'Outro assunto'];

    function perguntarAssunto() {
      bot('Em que podemos te ajudar?').then(function () {
        opcoes(ASSUNTOS, function (t) {
          eu(t);
          if (t === 'Outro assunto') {
            bot('Pode escrever em poucas palavras:').then(function () { pedir('mensagem', 'text', 'Escreva sua dúvida'); });
          } else { dados.mensagem = t; finalizar(); }
        });
        pedir('mensagem', 'text', 'Ou escreva sua dúvida');
      });
    }

    function finalizar() {
      travar();
      bot('Perfeito, ' + dados.nome.split(' ')[0] + '! Toque no botão abaixo para continuar a conversa com o nosso time no WhatsApp.').then(function () {
        var ir = el('button', 'wfs-ir', LOGO_WPP + 'Continuar no WhatsApp');
        ir.type = 'button';
        ir.addEventListener('click', abrirWhatsApp);
        conversa.appendChild(ir); rolar();
        ir.focus();
      });
    }

    function textoWhatsApp() {
      var linhas = ['Olá! Sou ' + dados.nome + ' e preciso de ajuda com o Wise Fit.', '', 'Assunto: ' + dados.mensagem, 'E-mail: ' + dados.email];
      if (ctx.planoNome) linhas.push('Plano: ' + ctx.planoNome + (ctx.periodo ? ' ' + ctx.periodo : ''));
      if (ctx.checkoutId) linhas.push('Pedido: ' + ctx.checkoutId.slice(0, 8));
      return linhas.join('\n');
    }

    var gravado = false;
    function gravar() {
      if (gravado) return; gravado = true;
      var T = window.WiseFitTracking;
      var c = {};
      try { c = (T && T.contexto && T.contexto()) || {}; } catch (e) { c = {}; }
      var corpo = {
        nome: dados.nome, email: dados.email, telefone: dados.telefone, mensagem: dados.mensagem,
        pagina: ctx.pagina, situacao: ctx.situacao, checkout_id: ctx.checkoutId,
        plano: ctx.plano, periodo: ctx.periodo,
        pagina_url: location.href, referrer: document.referrer || '',
        fbp: c.fbp || '', teste: !!c.teste,
        website: mel.value, enviado_em: new Date().toISOString()
      };
      try {
        fetch(WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), keepalive: true })
          .catch(function () { /* o WhatsApp abre mesmo se o registro falhar */ });
      } catch (e) { /* idem */ }
      if (T && T.evento) { try { T.evento('Contact', { content_name: 'suporte_whatsapp', content_category: ctx.pagina }); } catch (e) { /* nunca travar */ } }
    }

    function abrirWhatsApp() {
      gravar();
      var url = 'https://wa.me/' + NUMERO + '?text=' + encodeURIComponent(textoWhatsApp());
      var w = window.open(url, '_blank', 'noopener');
      if (!w) location.href = url;   // bloqueador de pop-up: abre na mesma aba
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!etapa) return;
      var v = campo.value.trim();
      if (etapa === 'nome') {
        if (v.length < 2) { erro.textContent = 'Digite seu nome.'; return; }
        dados.nome = v; eu(v); travar();
        bot('Prazer, ' + v.split(' ')[0] + '! Qual é o seu e-mail?').then(function () { pedir('email', 'email', 'seu@email.com', ctx.email); });
      } else if (etapa === 'email') {
        if (!RE_EMAIL.test(v)) { erro.textContent = 'Confira o e-mail: parece incompleto.'; return; }
        dados.email = v.toLowerCase(); eu(dados.email); travar();
        bot('E o seu WhatsApp com DDD?').then(function () { pedir('telefone', 'tel', '(11) 99999-9999', ctx.telefone ? mascaraTel(ctx.telefone) : ''); });
      } else if (etapa === 'telefone') {
        var d = soDigitos(v).replace(/^55(?=\d{10,11}$)/, '');
        if (d.length < 10 || d.length > 11) { erro.textContent = 'Digite o número com DDD, ex.: (11) 99999-9999.'; return; }
        dados.telefone = mascaraTel(d); eu(dados.telefone); travar();
        perguntarAssunto();
      } else if (etapa === 'mensagem') {
        if (v.length < 2) { erro.textContent = 'Escreva sua dúvida ou escolha uma opção.'; return; }
        var caixa = conversa.querySelector('.wfs-opcoes'); if (caixa) caixa.remove();
        dados.mensagem = v; eu(v); finalizar();
      }
    });

    campo.addEventListener('input', function () {
      if (etapa === 'telefone') campo.value = mascaraTel(campo.value);
      if (erro.textContent) erro.textContent = '';
    });

    function comecar() {
      iniciou = true;
      ctx = contexto();
      var temTudo = ctx.nome && RE_EMAIL.test(ctx.email) && soDigitos(ctx.telefone).length >= 10;
      bot('Oi! 👋 Aqui é o suporte do Wise Fit.').then(function () {
        if (temTudo) {
          var primeiro = String(ctx.nome).trim().split(' ')[0];
          return bot('Vi que você é ' + primeiro + ', com o e-mail ' + ctx.email + ' e o WhatsApp ' + mascaraTel(ctx.telefone) + '. Os dados estão certos?').then(function () {
            opcoes(['Sim, estão certos', 'Quero corrigir'], function (t) {
              eu(t);
              if (t.indexOf('Sim') === 0) {
                dados.nome = String(ctx.nome).trim(); dados.email = String(ctx.email).toLowerCase(); dados.telefone = mascaraTel(ctx.telefone);
                perguntarAssunto();
              } else {
                bot('Sem problema. Qual é o seu nome?').then(function () { pedir('nome', 'text', 'Seu nome', ctx.nome); });
              }
            });
          });
        }
        return bot('Para te atender mais rápido, qual é o seu nome?').then(function () { pedir('nome', 'text', 'Seu nome', ctx.nome); });
      });
    }

    function abrir() {
      janela.hidden = false; botao.setAttribute('aria-expanded', 'true');
      if (!iniciou) comecar(); else if (!campo.disabled) campo.focus();
    }
    function fechar() {
      janela.hidden = true; botao.setAttribute('aria-expanded', 'false'); botao.focus();
    }

    botao.addEventListener('click', function () { if (janela.hidden) abrir(); else fechar(); });
    janela.querySelector('.wfs-fechar').addEventListener('click', fechar);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !janela.hidden) fechar(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})(window, document);
