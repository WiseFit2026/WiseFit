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

/* Planos da conta de TESTE do Mercado Pago (criados em 04/12/2026 por scripts/criar-planos-mp.js).
   Usados só quando MP_PLANOS não está definida na Vercel. Em produção, definir MP_PLANOS
   com os ids dos planos de produção — senão estes ids de teste não vão ser encontrados.
   Faltam escala-semestral e escala-anual: o Mercado Pago recusa assinatura acima de R$ 4.000. */
const PLANOS_TESTE = {
  'trial-mensal': '0370b4bebd554b5bbf71bb9914967282',   // TEMPORÁRIO: plano de PRODUÇÃO de R$ 5 para o teste real (04/12). Voltar para 'a7bac1067d114d168c6631e5ddf64df0'.
  'trial-trimestral': '247eb7f0d73941e49cfe1114b4b0d52b',
  'trial-semestral': '4f167a2f9930473286a5263d4d5317c2',
  'trial-anual': '8f61efd2c6684dadb03e0c6895c8c4de',
  'starter-mensal': '0abb4ee435324b76931d93462ba21889',
  'starter-trimestral': 'adef2acb16b54784a2538c2dfa5954bc',
  'starter-semestral': '529230ce8db94dc3ba2cb14498a79bfe',
  'starter-anual': 'cf65a574e7024bfebeb7b4bf0bd81ad9',
  'popular-mensal': 'b564b919900a4b1384be736207baa548',
  'popular-trimestral': '43c0ce19c4fb49568b9f34a172778b1f',
  'popular-semestral': '1f861165c6a54ea084e15a0f5c39e02b',
  'popular-anual': '51e52e857d6b46fcb4a79dfb09624ce7',
  'escala-mensal': 'ddbc6e1570384aa1a11928f1126dbf19',
  'escala-trimestral': 'f379c4d7462e4eca9ede63ce613a0aa5'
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
  try { tabela = process.env.MP_PLANOS ? JSON.parse(process.env.MP_PLANOS) : PLANOS_TESTE; }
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
