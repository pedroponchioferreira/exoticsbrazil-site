/* EB Studio sem internet. Vale só para /studio/ e guarda só o que é do próprio site: a página, as letras e os desenhos.
   Os programas e modelos de outros servidores NÃO passam por aqui: quem baixa, confere (SHA-256) e guarda é o Studio.
   Atualização: a página vem sempre da rede primeiro, então publicar uma versão nova não exige mexer neste arquivo.
   Só suba o número da GAVETA se a lista ou a regra abaixo mudar. Aba aberta nunca é recarregada à força. */
'use strict';
const GAVETA = 'eb-studio-app-v1', PAGINA = '/studio/', ESPERA = 3000;
const LETRAS = '/assets/fonts/', DESENHOS = '/assets/img/identidade/';
// Sem estes o Studio não abre ou a marca sai errada na placa
const ESSENCIAIS = [PAGINA, DESENHOS + 'simbolo-eb-branco.png', DESENHOS + 'logo-exoticsbrazil-branco.png', LETRAS + 'barlow-condensed-800-latin.woff2'];
const COMPLEMENTOS = ['/studio/manifest.webmanifest', DESENHOS + 'icone-192.png', LETRAS + 'barlow-condensed-600-latin.woff2', LETRAS + 'barlow-condensed-700-latin.woff2', LETRAS + 'barlow-condensed-900-latin.woff2', LETRAS + 'plus-jakarta-sans-400-700-latin.woff2', LETRAS + 'jetbrains-mono-400-500-latin.woff2'];

const serve = r => r.ok && r.type === 'basic' && !r.redirected;
async function buscarSeFalta(url) {
  const g = await caches.open(GAVETA);
  if (await g.match(url)) return;
  const r = await fetch(url, { cache: 'no-cache' });
  if (!serve(r)) throw new Error(url);
  await g.put(url, r);
}
// Devolve true quando tudo o que é essencial está guardado
async function guardarTudo() {
  COMPLEMENTOS.forEach(u => buscarSeFalta(u).catch(() => {}));
  return (await Promise.allSettled(ESSENCIAIS.map(buscarSeFalta))).every(r => r.status === 'fulfilled');
}
// Só escreve em gaveta que existe: depois da limpeza, uma aba ainda aberta não recria nada
async function atualizar(chave, r) { try { if (await caches.has(GAVETA)) await (await caches.open(GAVETA)).put(chave, r); } catch (e) {} }

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(guardarTudo().then(ok => { if (!ok) throw new Error('incompleto'); })); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith('eb-studio-app-') && n !== GAVETA) await caches.delete(n);
  await self.clients.claim();
})()));
// A página pergunta se está tudo guardado; o que faltar é buscado agora
self.addEventListener('message', e => { if (e.data === 'guardar' && e.ports[0]) e.waitUntil(guardarTudo().catch(() => false).then(ok => e.ports[0].postMessage(ok))); });

// Página: rede primeiro. Rede muda por 3 s, caída ou com erro do servidor: vale a guardada, e a nova que chegar depois fica para a próxima.
async function pagina(e) {
  const guardada = () => caches.match(PAGINA, { cacheName: GAVETA });
  const rede = fetch(e.request, { cache: 'no-cache' }).then(r => { if (serve(r)) e.waitUntil(atualizar(PAGINA, r.clone())); return r; });
  e.waitUntil(rede.catch(() => {}));
  const demora = new Promise(ok => setTimeout(ok, ESPERA)).then(guardada).then(g => g || rede);
  try {
    const r = await Promise.race([rede, demora]);
    return r.status >= 500 && await guardada() || r;
  } catch (x) { return await guardada() || Response.error(); }
}
// Letras e desenhos: a guardada na hora, e a da rede atualiza por trás
async function peca(e) {
  const g = await caches.match(e.request, { cacheName: GAVETA });
  const rede = fetch(e.request).then(r => { if (serve(r)) e.waitUntil(atualizar(e.request, r.clone())); return r; });
  if (g) { e.waitUntil(rede.catch(() => {})); return g; }
  try { return await rede; } catch (x) { return await caches.match(e.request, { cacheName: GAVETA, ignoreSearch: true }) || Response.error(); }
}
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (u.origin === self.location.origin) {
    if (q.method !== 'GET') return;
    if (q.mode === 'navigate') { if (u.pathname === PAGINA || u.pathname === PAGINA + 'index.html') e.respondWith(pagina(e)); return; }
    if (u.pathname === '/studio/manifest.webmanifest' || u.pathname.startsWith(LETRAS) || u.pathname.startsWith(DESENHOS)) e.respondWith(peca(e));
    return;
  }
  // Sem internet, a contagem de visitas recebe uma resposta vazia em vez de virar erro. Com internet, nada de fora é tocado.
  if (!self.navigator.onLine && (u.href.startsWith('https://www.google.com/g/collect') || /(^|\.)(googletagmanager|google-analytics|analytics\.google)\.com$/.test(u.hostname))) e.respondWith(new Response('', { headers: { 'content-type': 'text/javascript' } }));
});
