# WiseFit — landing page + checkout de assinatura

Site estático com uma função serverless. Sem build, sem dependência.
Pagamento pelo **Mercado Pago (Assinaturas)**: cobra o **período inteiro** e
renova a cada período (trimestral = 3 meses de uma vez, a cada 3 meses).

```
index.html                  a landing page
checkout.html               atende as 16 URLs /checkout/{plano}-{periodo}
checkout-status.html        /checkout/status
api/assinatura.js           cria a assinatura no MP (usa o Access Token)
scripts/criar-planos-mp.js  cria os 16 planos no MP, uma vez
assets/planos.js            matriz de planos — fonte única de tudo
assets/tracking.js          Pixel + CAPI (_fbp, _fbc, UTMs, event_id)
vercel.json                 rewrites das rotas + cabeçalhos
```

## 1. Deploy

Add New → Project → importa o repositório → Framework Preset **Other**,
Build Command e Output Directory **vazios**. A Vercel detecta `api/` sozinha.
As rotas de checkout dependem dos `rewrites` do `vercel.json`.

## 2. Credenciais

Só a **Public Key** mora no código — ela é pública por natureza, qualquer um
a vê no código-fonte da página. Hoje está a de **teste**, em
`CHAVE_PUBLICA_MP`, no topo do script de `checkout.html`; a de produção está
no comentário logo acima, para trocar numa linha quando o teste ponta a ponta
for aprovado.

Todo o resto vai para **Vercel → Settings → Environment Variables**, nunca
para o repositório:

| Nome | Conteúdo | Ambiente |
|---|---|---|
| `MP_ACCESS_TOKEN` | Access Token do Mercado Pago | o de teste em **Preview**, o de produção em **Production** |
| `MP_PLANOS` | JSON com as 16 chaves `{plano}-{periodo}` → `preapproval_plan_id` | idem |

O `.gitignore` já barra `.env`, `*secret*`, `*credenciais*` e `API*.txt`.

## 3. Criar os 16 planos no Mercado Pago (uma vez)

```bash
MP_ACCESS_TOKEN=... BACK_URL=https://seu-dominio node scripts/criar-planos-mp.js
```

Sem `--aplicar` ele só mostra o que faria. Confira frequência e valor de cada
plano e rode de novo com `--aplicar`. Ele lista o que já existe e reaproveita
pelo `reason`, então rodar duas vezes não duplica. No fim imprime o JSON
pronto para colar em `MP_PLANOS`.

Comece pelo Access Token de **teste**. Produção só depois do teste aprovado.

## 4. A jornada

```
LP → pré-checkout (n8n) → checkout_id → /checkout/{plano}-{periodo}?checkout_id=…
   → Card Payment Brick → POST /api/assinatura → /checkout/status?…
```

Sem tela intermediária: ao enviar o formulário a pessoa cai direto no cartão,
com nome e e-mail já preenchidos.

O `checkout_id` (UUID v4) viaja na query string **e** no `sessionStorage`.
Se faltar, o checkout não mostra o cartão: pede os dados antes, para que
nenhuma assinatura nasça sem id. Ele vira o `external_reference` da assinatura
— **é o que liga a venda ao formulário**. Se esse campo não for o `checkout_id`,
o rastreamento quebra.

## 5. Planos

Tudo em `assets/planos.js`. Os ids (`trial`, `starter`, `popular`, `escala`) e
os períodos (`mensal`, `trimestral`, `semestral`, `anual`) são **contrato**:
aparecem nas 16 URLs, no corpo de `/api/assinatura` e nas chaves de `MP_PLANOS`.
Não renomear. O plano "500" tem id `escala`; o cliente só vê o nome.
Desde 13/12/2026 só há mensal (Basic, Starter, Popular) e trimestral (Starter, Popular, 500). O id `trial` aparece como **Basic**. Ver `periodos` e `destaqueEm` em `planos.js`.

## 6. Testar

Janela anônima, sem login no Mercado Pago. Cartões de teste, CVV `123`,
validade futura. O nome do titular define o resultado: `APRO` aprova,
`OTHE` recusa, `CONT` deixa pendente.

No console, `WiseFitTracking.historico()` lista os eventos que a página
disparou e com que `event_id` — funciona mesmo com o Pixel desligado.

Sem rewrites (abrindo o arquivo direto), use `checkout.html?p=starter-trimestral`.

## 7. Trocar o vídeo da LP

Procure `PLACEHOLDER` no `index.html` e troque o bloco `<div class="video">`
por um `<video>` apontando para `assets/wisefit.mp4`.
