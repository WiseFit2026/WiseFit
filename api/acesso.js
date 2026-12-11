/* ============================================================================
   GET /api/acesso?checkout_id=...&assinatura_id=...  ·  função serverless da Vercel
   ----------------------------------------------------------------------------
   Devolve os dados de acesso que a página de obrigado mostra depois da compra:
     login = e-mail da compra
     senha = os 6 últimos dígitos do ID do pagamento no Mercado Pago

   A conta em si é criada pelo WiseFit (endpoint do Erich) quando recebe o
   evento compra.aprovada. A regra da senha é a mesma dos dois lados, então
   nada de senha trafega entre os sistemas.

   Proteções:
     · exige o par checkout_id + assinatura_id, e confere no Mercado Pago que a
       assinatura pertence àquele checkout (external_reference);
     · só responde para assinatura criada nas últimas 72 horas;
     · usa o PRIMEIRO pagamento aprovado da assinatura (renovação não muda a senha);
     · resposta com Cache-Control: no-store.

   Enquanto o Mercado Pago ainda não gerou o pagamento (leva alguns segundos),
   responde { ok: true, pronto: false } e a página tenta de novo.
   ========================================================================== */

'use strict';

const RE_UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RE_ASSINATURA = /^[0-9a-f]{32}$/i;
const JANELA_MS = 72 * 60 * 60 * 1000;

async function mp(caminho) {
  const r = await fetch('https://api.mercadopago.com' + caminho, {
    headers: { 'Authorization': 'Bearer ' + process.env.MP_ACCESS_TOKEN }
  });
  const dados = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, dados };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, erro: 'metodo_nao_permitido' });
  }

  const checkoutId = String((req.query && req.query.checkout_id) || '');
  const assinaturaId = String((req.query && req.query.assinatura_id) || '');
  if (!RE_UUID4.test(checkoutId) || !RE_ASSINATURA.test(assinaturaId)) {
    return res.status(400).json({ ok: false, erro: 'parametros' });
  }
  if (!process.env.MP_ACCESS_TOKEN) {
    console.error('MP_ACCESS_TOKEN ausente');
    return res.status(500).json({ ok: false, erro: 'configuracao' });
  }

  try {
    /* 1. a assinatura existe e é deste checkout? */
    const a = await mp('/preapproval/' + encodeURIComponent(assinaturaId));
    const ass = a.dados || {};
    if (!a.ok || ass.external_reference !== checkoutId) {
      return res.status(404).json({ ok: false, erro: 'nao_encontrado' });
    }
    const criada = Date.parse(ass.date_created || '');
    if (!criada || Date.now() - criada > JANELA_MS) {
      return res.status(410).json({ ok: false, erro: 'expirado' });
    }
    if (ass.status !== 'authorized') {
      return res.status(200).json({ ok: true, pronto: false, situacao: ass.status || '' });
    }

    /* 2. primeiro pagamento aprovado da assinatura */
    const p = await mp('/authorized_payments/search?preapproval_id=' + encodeURIComponent(assinaturaId));
    const lista = (p.dados && Array.isArray(p.dados.results)) ? p.dados.results : [];
    const aprovados = lista
      .filter((x) => x && x.payment && x.payment.id && x.payment.status === 'approved')
      .sort((x, y) => Date.parse(x.date_created || 0) - Date.parse(y.date_created || 0));

    if (!aprovados.length) {
      return res.status(200).json({ ok: true, pronto: false, situacao: 'aguardando_pagamento' });
    }

    const pagamentoId = String(aprovados[0].payment.id);

    /* a assinatura costuma vir sem payer_email; o pagamento traz o do cartão.
       A página prefere o e-mail do pré-checkout (é com ele que a conta é criada)
       e só usa este se a sessão do navegador tiver se perdido. */
    let login = String(ass.payer_email || '');
    if (!login) {
      const pg = await mp('/v1/payments/' + encodeURIComponent(pagamentoId));
      login = String((pg.dados && pg.dados.payer && pg.dados.payer.email) || '');
    }

    return res.status(200).json({
      ok: true,
      pronto: true,
      login,
      senha: pagamentoId.slice(-6)
    });
  } catch (e) {
    console.error('falha ao consultar o Mercado Pago (acesso)', { checkout_id: checkoutId });
    return res.status(502).json({ ok: false, erro: 'mercado_pago_indisponivel' });
  }
};
