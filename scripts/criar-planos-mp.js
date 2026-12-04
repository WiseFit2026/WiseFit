#!/usr/bin/env node
/* ============================================================================
   Cria (uma vez) os 16 planos de assinatura no Mercado Pago e imprime o JSON
   pronto para colar em MP_PLANOS.

     MP_ACCESS_TOKEN=... BACK_URL=https://wisefit.exemplo.com.br \
       node scripts/criar-planos-mp.js [--aplicar]

   Sem --aplicar ele só mostra o que faria. Antes de criar, lista os planos que
   já existem e reaproveita pelo `reason`, para não duplicar em caso de
   reexecução. O token é lido do ambiente: nunca escrever token neste arquivo.
   ========================================================================== */

'use strict';

const API = 'https://api.mercadopago.com';
const TOKEN = process.env.MP_ACCESS_TOKEN || '';
const BACK_URL = process.env.BACK_URL || '';
const APLICAR = process.argv.includes('--aplicar');

/* a matriz vem do mesmo arquivo que as páginas usam, para não divergir */
global.window = {};
require('../assets/planos.js');
const PL = global.window.WiseFitPlanos;

const reasonDe = (p, per) => 'Assinatura ' + PL.CICLOS[per].rotulo + ' · ' + p.nome;

async function mp(caminho, opcoes) {
  const r = await fetch(API + caminho, Object.assign({
    headers: { 'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }
  }, opcoes || {}));
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('HTTP ' + r.status + ' em ' + caminho + ' · ' + JSON.stringify(corpo).slice(0, 300));
  return corpo;
}

async function existentes() {
  const mapa = new Map();
  let offset = 0;
  for (;;) {
    const pagina = await mp('/preapproval_plan/search?limit=100&offset=' + offset);
    const lista = pagina.results || [];
    lista.forEach((p) => { if (p.reason && p.status === 'active') mapa.set(p.reason, p.id); });   // ignora planos cancelados
    offset += lista.length;
    if (!lista.length || offset >= (pagina.paging && pagina.paging.total ? pagina.paging.total : 0)) break;
  }
  return mapa;
}

(async () => {
  if (!TOKEN) { console.error('Falta MP_ACCESS_TOKEN no ambiente.'); process.exit(1); }
  if (!BACK_URL) { console.error('Falta BACK_URL (ex.: https://seu-dominio) no ambiente.'); process.exit(1); }

  const jaExistem = await existentes();
  console.log('planos já existentes nesta conta: ' + jaExistem.size + '\n');

  const tabela = {};
  for (const p of PL.PLANOS) {
    for (const per of Object.keys(PL.CICLOS)) {
      const chave = PL.slugDe(p.id, per);
      const reason = reasonDe(p, per);
      const valor = PL.precoPeriodo(p, per);
      const meses = PL.CICLOS[per].meses;

      if (jaExistem.has(reason)) {
        tabela[chave] = jaExistem.get(reason);
        console.log('= ' + chave.padEnd(20) + ' já existe   ' + tabela[chave]);
        continue;
      }
      if (!APLICAR) {
        console.log('+ ' + chave.padEnd(20) + 'criaria      ' + meses + ' mes(es) · R$ ' + valor.toFixed(2) + ' · ' + reason);
        continue;
      }
      const criado = await mp('/preapproval_plan', {
        method: 'POST',
        body: JSON.stringify({
          reason: reason,
          auto_recurring: {
            frequency: meses,
            frequency_type: 'months',
            transaction_amount: valor,
            currency_id: 'BRL'
          },
          back_url: BACK_URL.replace(/\/+$/, '') + '/checkout/status'
        })
      });
      tabela[chave] = criado.id;
      console.log('+ ' + chave.padEnd(20) + 'criado       ' + criado.id);
    }
  }

  if (APLICAR) {
    console.log('\nMP_PLANOS (colar em Environment Variables, numa linha só):\n');
    console.log(JSON.stringify(tabela));
  } else {
    console.log('\nNada foi criado. Rode de novo com --aplicar quando conferir a lista acima.');
  }
})().catch((e) => { console.error('\n' + e.message); process.exit(1); });
