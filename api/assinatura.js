/* ============================================================================
   POST /api/assinatura  ·  função serverless da Vercel
   ----------------------------------------------------------------------------
   Cria a assinatura no Mercado Pago. Mora aqui, e não no navegador, porque usa
   o Access Token — que nunca pode sair do servidor.

   Variáveis de ambiente (Vercel → Settings → Environment Variables):
     MP_ACCESS_TOKEN   Access Token do Mercado Pago (teste em Preview, produção
                       em Production). Nunca no código nem no repositório.
     MP_PLANOS         JSON com as 16 chaves {plano}-{periodo} -> preapproval_plan_id
                       ex.: {"starter-trimestral":"2c9380...", ...}

   Regras que esta função não quebra:
     · valor e id de plano NUNCA vêm da página — são resolvidos aqui;
     · external_reference = checkout_id, senão o rastreamento perde a venda;
     · dado de cartão não é gravado em lugar nenhum, nem em log.
   ========================================================================== */

'use strict';

const PLANOS = ['trial', 'starter', 'popular', 'escala'];
const PERIODOS = ['mensal', 'trimestral', 'semestral', 'anual'];
const RE_UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* Planos de PRODUÇÃO do Mercado Pago (criados em 04/12/2026; os de teste foram cancelados).
   Usados quando a variável MP_PLANOS não está definida na Vercel.
   Faltam escala-semestral e escala-anual: o Mercado Pago recusa assinatura acima de R$ 4.000
   ("Cannot pay an amount greater than R$ 4000.00"), também em produção. */
const PLANOS_PADRAO = {
  'trial-mensal': '5c501dc8e26d408aaac2c57748cb2d46', // TEMPORÁRIO: plano de teste R$ 1,00. Voltar para 'f76d43462a1344a2afbf7a2097a73991' (R$ 49) depois do teste.
  'trial-trimestral': 'e0190a39a6c940409f966fee849cbad5',
  'trial-semestral': '7f251e7bb49840bcb24a940a551dabde',
  'trial-anual': 'cd679fbcfdb043b895743a9820b4b931',
  'starter-mensal': 'cb26b85d70774fc29466f2f45c49c36a',
  'starter-trimestral': '947a370d3a3c4c71a47695240fc283bf',
  'starter-semestral': '3696b0b53b6f4457bcf30ce708505a47',
  'starter-anual': '2d4e70311d0d47c7bf73758694ffea30',
  'popular-mensal': 'aecfc537669e4886a710f787924cb722',
  'popular-trimestral': 'a18db86991d542eaad938367b45ac3c5',
  'popular-semestral': '5ff44bfca69741548513800af3ae0e39',
  'popular-anual': 'c8acc4feaf974e00be060244501b3c3c',
  'escala-mensal': '55e51ec70d114356b05c7a01cf640bec',
  'escala-trimestral': '9faa56c51c2c45778752e35c23f808dd'
};

function lerCorpo(req) {
  const b = req.body;
  if (!b) return {};
  if (typeof b === 'string') { try { return JSON.parse(b); } catch (e) { return {}; } }
  return b;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, erros: ['metodo_nao_permitido'] });
  }

  const corpo = lerCorpo(req);
  const checkoutId = String(corpo.checkout_id || '');
  const plano = String(corpo.plano || '');
  const periodo = String(corpo.periodo || '');
  const cardTokenId = String(corpo.card_token_id || '');
  const payerEmail = String(corpo.payer_email || '').trim();

  /* ---- 1. validação ---- */
  const erros = [];
  if (!RE_UUID4.test(checkoutId)) erros.push('checkout_id');
  if (PLANOS.indexOf(plano) === -1) erros.push('plano');
  if (PERIODOS.indexOf(periodo) === -1) erros.push('periodo');
  if (!cardTokenId) erros.push('card_token_id');
  if (!RE_EMAIL.test(payerEmail)) erros.push('payer_email');
  if (erros.length) return res.status(400).json({ ok: false, erros });

  /* ---- 2. o id do plano vem do servidor, nunca da página ---- */
  let tabela;
  try { tabela = process.env.MP_PLANOS ? JSON.parse(process.env.MP_PLANOS) : PLANOS_PADRAO; }
  catch (e) {
    console.error('MP_PLANOS não é um JSON válido');
    return res.status(500).json({ ok: false, erros: ['configuracao'] });
  }

  const chave = plano + '-' + periodo;
  const planoId = tabela[chave];
  if (!planoId) {
    console.error('plano sem preapproval_plan_id em MP_PLANOS:', chave);
    return res.status(500).json({ ok: false, erros: ['plano_nao_configurado'] });
  }
  if (!process.env.MP_ACCESS_TOKEN) {
    console.error('MP_ACCESS_TOKEN ausente');
    return res.status(500).json({ ok: false, erros: ['configuracao'] });
  }

  /* ---- 3. cria a assinatura ---- */
  let resposta, dados;
  try {
    resposta = await fetch('https://api.mercadopago.com/preapproval', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + process.env.MP_ACCESS_TOKEN,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        preapproval_plan_id: planoId,
        card_token_id: cardTokenId,
        payer_email: payerEmail,
        external_reference: checkoutId,   // liga a assinatura ao pré-checkout
        status: 'authorized'
      })
    });
    dados = await resposta.json().catch(() => ({}));
  } catch (e) {
    console.error('falha ao falar com o Mercado Pago', { checkout_id: checkoutId, chave });
    return res.status(502).json({ ok: false, erros: ['mercado_pago_indisponivel'] });
  }

  /* ---- 4. devolve só o necessário; o corpo bruto do MP não sai daqui ---- */
  const situacao = dados && dados.status;
  const assinaturaId = (dados && dados.id) ? String(dados.id) : '';

  if (resposta.ok && (situacao === 'authorized' || situacao === 'pending')) {
    console.log('assinatura criada', { checkout_id: checkoutId, plano, periodo, status: situacao });
    return res.status(200).json({ ok: true, status: situacao, assinatura_id: assinaturaId });
  }

  const motivo = (dados && (dados.message || (dados.cause && dados.cause[0] && dados.cause[0].description))) || '';
  console.log('assinatura recusada', { checkout_id: checkoutId, plano, periodo, status: situacao || resposta.status });
  return res.status(402).json({ ok: false, status: 'rejected', motivo: String(motivo).slice(0, 160) });
};
