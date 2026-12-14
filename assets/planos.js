/* ============================================================================
   WiseFit · planos.js
   ----------------------------------------------------------------------------
   Fonte única da matriz de planos. Lida pela LP, pelo checkout e pela página
   de status. Os ids de plano e de período são CONTRATO: aparecem nas 16 URLs
   (/checkout/starter-trimestral), no corpo enviado a /api/assinatura e nas
   chaves de MP_PLANOS. NÃO RENOMEAR. O plano "500" tem id `escala`; o cliente
   só vê o nome.

   Modelo de cobrança (decidido): a assinatura cobra o PERÍODO INTEIRO e renova
   a cada período. Trimestral = 3 meses de uma vez, a cada 3 meses.
   O valor é só informativo — quem cobra é o plano no Mercado Pago.

   Desde 13/12/2026 só existem os períodos mensal e trimestral
   (14/12: Basic entrou também no trimestral):
     mensal      Basic · Starter (destaque) · Popular
     trimestral  Basic · Starter · Popular (destaque) · 500
   `periodos` diz em quais períodos o plano é vendido e `destaqueEm` em quais
   ele é o cartão do meio, com o selo. Os preços são os mesmos de antes.
   ========================================================================== */

(function (window) {
  'use strict';

  var PLANOS = [
    { id: 'trial',   nome: 'Basic',   creditos: 10,  preco: 49,   fotos: 10,  videos: 2,   nota: 'Para você testar e ver se gosta', periodos: ['mensal', 'trimestral'] },
    { id: 'starter', nome: 'Starter', creditos: 50,  preco: 159,  fotos: 50,  videos: 10,   nota: 'Ideal para começar', periodos: ['mensal', 'trimestral'], destaqueEm: ['mensal'], selo: 'Mais escolhido' },
    { id: 'popular', nome: 'Popular', creditos: 200, preco: 519,  fotos: 200, videos: 40,  nota: 'Melhor custo para começar a escalar', periodos: ['mensal', 'trimestral'], destaqueEm: ['trimestral'], selo: 'Mais escolhido' },
    { id: 'escala',  nome: '500',     creditos: 500, preco: 1119, fotos: 500, videos: 100, nota: 'Para catálogos maiores', periodos: ['trimestral'] }
  ];

  var CICLOS = {
    mensal:     { meses: 1,  desconto: 0,   rotulo: 'Mensal',     texto: 'todo mês' },
    trimestral: { meses: 3,  desconto: .20, rotulo: 'Trimestral', texto: 'a cada 3 meses' }
  };

  function centavos(v) { return Math.round(v * 100) / 100; }

  function dinheiro(v) {
    return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  /* o plano é vendido neste período? */
  function temPeriodo(p, per) {
    return !!p && (!p.periodos || p.periodos.indexOf(per) > -1);
  }

  /* planos vendidos no período, na ordem da página */
  function planosDo(per) { return PLANOS.filter(function (p) { return temPeriodo(p, per); }); }

  /* o plano em destaque no período (o do meio) */
  function destaqueDo(per) {
    var lista = planosDo(per);
    return lista.filter(function (p) { return p.destaqueEm && p.destaqueEm.indexOf(per) > -1; })[0] ||
           lista[Math.floor(lista.length / 2)] || null;
  }

  function plano(id) { return PLANOS.filter(function (p) { return p.id === id; })[0] || null; }
  function ciclo(id) { return Object.prototype.hasOwnProperty.call(CICLOS, id) ? CICLOS[id] : null; }

  /* valor de UMA cobrança: preço mensal × meses × (1 − desconto) */
  function precoPeriodo(p, per) {
    var c = CICLOS[per];
    return centavos(p.preco * c.meses * (1 - c.desconto));
  }

  /* o mesmo valor diluído por mês — é o que a LP anuncia e a linha de equivalência repete */
  function precoMensal(p, per) {
    return centavos(p.preco * (1 - CICLOS[per].desconto));
  }

  /* "starter-trimestral" -> { plano, periodo, ciclo } ou null */
  function lerSlug(slug) {
    if (!slug) return null;
    var partes = String(slug).toLowerCase().split('-');
    if (partes.length !== 2) return null;
    var p = plano(partes[0]);
    var c = ciclo(partes[1]);
    return (p && c && temPeriodo(p, partes[1])) ? { plano: p, periodo: partes[1], ciclo: c } : null;
  }

  function slugDe(idPlano, periodo) { return idPlano + '-' + periodo; }

  window.WiseFitPlanos = {
    PLANOS: PLANOS,
    CICLOS: CICLOS,
    dinheiro: dinheiro,
    plano: plano,
    ciclo: ciclo,
    temPeriodo: temPeriodo,
    planosDo: planosDo,
    destaqueDo: destaqueDo,
    precoPeriodo: precoPeriodo,
    precoMensal: precoMensal,
    lerSlug: lerSlug,
    slugDe: slugDe
  };
})(window);
