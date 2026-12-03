# WiseFit — landing page

Página estática da landing do **WiseFit** (Compuwise). Um único `index.html`
com o CSS e o JS embutidos, mais a pasta `assets/`. Não tem build, não tem
dependência, não precisa de Node.

## Deploy na Vercel

1. Suba este conteúdo num repositório.
2. Na Vercel: **Add New → Project → Import** o repositório.
3. Framework Preset: **Other**. Build Command: vazio. Output Directory: vazio
   (a raiz já é o site).
4. Deploy.

O `vercel.json` só define cabeçalhos de cache e duas proteções de resposta.

## Antes de ligar tráfego: dois campos a preencher

| Arquivo | Campo | O que acontece hoje |
|---|---|---|
| `assets/tracking.js` | `PIXEL_ID` | vazio = Pixel desligado. Nada quebra, mas nenhum evento sai do navegador. |
| `index.html` | `PAGINA_COMPRA` | vazio = após o envio o formulário mostra "entramos em contato" em vez de levar ao pagamento. |

`PAGINA_COMPRA` pode ficar vazio se o próprio webhook do n8n devolver um
`checkout_url` — a página usa esse campo quando ele existe.

## Como o formulário funciona

`index.html` faz `POST` em `https://n8n.growthmidias.com.br/webhook/pre-checkout-compuwise`
e espera de volta um `checkout_id` (aceita também `checkoutId` ou `id`).
O `event_id` enviado no payload é o **mesmo** usado no Pixel — é o que deduplica
o evento entre navegador e CAPI.

> Esse endpoint é chamado pelo navegador, logo é público por natureza. Ele não
> tem autenticação: vale proteger no n8n (token no cabeçalho + limite por IP)
> antes de rodar mídia, senão a tabela `pre_checkout` aceita qualquer POST.

## Trocar o vídeo

Em `index.html`, procure `PLACEHOLDER` e substitua o bloco
`<div class="video" id="videoWiseFit">` por:

```html
<div class="video">
  <video controls playsinline poster="assets/video-capa.jpg">
    <source src="assets/wisefit.mp4" type="video/mp4">
  </video>
</div>
```

## Planos

A matriz de preços vive no array `PLANOS`, no script do `index.html`.
A flag `destaque: true` define qual cartão recebe o destaque visual (hoje o
Starter) e `PERIODOS` guarda os descontos por período.
