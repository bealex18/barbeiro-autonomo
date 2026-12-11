// Guardas de conteúdo: decisões do dono do projeto que não podem regredir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG, serviceCombo, appointmentServiceName } from '../js/config.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');
const pages = ['index.html', 'painel/index.html', '404.html'];
const jsFiles = readdirSync(join(root, 'js')).map((f) => `js/${f}`);
const shipped = [...pages, ...jsFiles].map((p) => [p, read(p)]);

test('noindex em todas as páginas e no netlify.toml', () => {
  for (const p of pages) assert.match(read(p), /<meta name="robots" content="noindex/, p);
  assert.match(read('netlify.toml'), /X-Robots-Tag = "noindex/);
});

test('package.json sem dependências, com type module e node --test', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.scripts.test, 'node --test');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

test('sem preços e flags padrão', () => {
  assert.equal(CONFIG.showPrices, false);
  assert.equal(CONFIG.loyaltyEnabled, false);
  for (const [p, src] of shipped) assert.ok(!/R\$\s?\d/.test(src), `preço em ${p}`);
});

test('nada de recursos/textos proibidos', () => {
  const banned = [/monte seu corte/i, /\bquiz\b/i, /calculadora/i, /toalha quente/i, /gourmet/i, /\bluxo\b/i, /antes e depois/i, /antes\/depois/i];
  for (const [p, src] of shipped) for (const re of banned) assert.ok(!re.test(src), `${re} em ${p}`);
});

test('rótulos de honestidade presentes', () => {
  const site = read('index.html');
  assert.match(site, /Depoimentos ilustrativos de exemplo/);
  assert.match(site, /Fotos ilustrativas/);
  assert.match(site, /Agenda simulada/);
  const painel = read('painel/index.html');
  // Decisão do dono: painel sem aniversariantes, cartão fidelidade e simulação didática.
  for (const gone of [/Aniversariantes/, /Cartão fidelidade/, /Simulação didática/]) assert.ok(!gone.test(painel), String(gone));
  assert.match(painel, /Nada é enviado automaticamente/);
  assert.match(read('js/painel.js'), /Agora · \$\{clock\.time\} \(simulado\)/);
});

test('WhatsApp: clientes fictícios sem número; só o comercial usa número', () => {
  for (const [p, src] of shipped) {
    const numbered = src.match(/wa\.me\/\d/g);
    assert.equal(numbered, null, `wa.me com número fixo em ${p}`);
  }
  assert.match(read('js/painel.js'), /waShareUrl\(/);
  assert.match(read('js/painel.js'), /rel: 'noopener noreferrer'/);
});

test('fotos: WebP ≤ 150 KB, width/height, lazy (menos a logo do topo) e alt', () => {
  for (const f of readdirSync(join(root, 'assets/img')).filter((f) => /\.(webp|jpe?g|png)$/i.test(f))) {
    assert.match(f, /\.webp$/, `${f} deveria ser WebP`);
    assert.ok(statSync(join(root, 'assets/img', f)).size <= 150 * 1024, `${f} passa de 150 KB`);
  }
  const imgs = read('index.html').match(/<img[\s\S]*?\/>/g);
  assert.ok(imgs.length >= 2 && imgs.length <= 5); // logo + no máximo 4 exemplos de corte
  for (const tag of imgs) {
    assert.match(tag, /width="\d+"/);
    assert.match(tag, /height="\d+"/);
    assert.match(tag, /alt="[^"]{15,}"/);
    if (tag.includes('logo.svg')) assert.ok(!tag.includes('loading="lazy"'));
    else assert.match(tag, /loading="lazy"/);
  }
});

test('nome/bairro só entram como texto (sem innerHTML no código)', () => {
  for (const [p, src] of shipped.filter(([p]) => p.endsWith('.js'))) assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(src), p);
});

test('a interface não acessa localStorage diretamente', () => {
  for (const p of ['js/site.js', 'js/painel.js', 'js/ui.js']) assert.ok(!/localStorage/.test(read(p)), p);
});

test('o barbeiro tem foto e slogan; cada profissional tem foto (arquivo existe, ≤ 150 KB) e alt', () => {
  for (const b of CONFIG.barbers) {
    assert.ok(b.photo && b.photoAlt && b.photoAlt.length > 10, b.id);
    assert.ok(statSync(join(root, b.photo)).size <= 150 * 1024, b.photo);
  }
  assert.match(read('index.html'), /id="barber-photo"/);
  assert.match(read('index.html'), /id="barber-slogan"/);
  for (const b of CONFIG.barbers.filter((x) => x.cutout)) assert.ok(statSync(join(root, b.cutout)).size <= 150 * 1024, b.cutout);
  assert.ok(CONFIG.barbers.every((b) => b.slogan && b.slogan.length > 10));
  assert.match(read('js/painel.js'), /sched__avatar/);
});

test('amarelo só nos botões de agendar e vermelho só no painel', () => {
  const siteCss = read('css/site.css');
  assert.ok(!/var\(--red\)/.test(siteCss), 'site.css não usa vermelho');
  const yellowUses = (siteCss.match(/var\(--yellow\)/g) || []).length;
  assert.equal(yellowUses, 0, 'site.css não usa amarelo fora de .btn--primary (base.css)');
});

test('link para o painel no site do cliente só pela chave demo.showPanelLink', () => {
  for (const p of ['index.html', 'js/site.js', '404.html']) assert.ok(!/painel\//.test(read(p)), p);
  assert.match(read('js/ui.js'), /current === 'painel' \|\| config\.demo\.showPanelLink/);
  assert.equal(typeof CONFIG.demo.showPanelLink, 'boolean');
});

test('crédito GBA Systems no site e no painel', () => {
  for (const p of ['index.html', 'painel/index.html']) assert.match(read(p), /class="gba-credit__name">GBA Systems</, p);
});

test('topo mostra o espaço da logo, não foto de pessoa', () => {
  const html = read('index.html');
  assert.match(html, /assets\/img\/logo\.svg/);
  assert.ok(!/hero-corte-perfil/.test(html));
});

test('serviços: só Corte, Barba e Sobrancelha', () => {
  assert.deepEqual(CONFIG.services.map((s) => s.id), ['corte', 'barba', 'sobrancelha']);
});

test('agendamento: WhatsApp obrigatório no passo 1 e aviso ao barbeiro ao confirmar', () => {
  const site = read('js/site.js');
  assert.match(site, /Informe seu WhatsApp com DDD para continuar/);
  assert.match(site, /window\.open\(notifyUrl\(r\.appointment\)/);
  for (const b of CONFIG.barbers) assert.equal(typeof b.whatsapp, 'string', b.id);
  assert.match(read('index.html'), /Modelos de corte/);
});

test('serviceCombo soma durações e junta nomes; agendamento antigo (só serviceId) segue funcionando', () => {
  assert.deepEqual(serviceCombo(['sobrancelha', 'corte']), { ids: ['corte', 'sobrancelha'], name: 'Corte + Sobrancelha', duration: 40 });
  assert.equal(serviceCombo([]), null);
  assert.equal(appointmentServiceName({ serviceId: 'barba' }), 'Barba');
  assert.equal(appointmentServiceName({ serviceId: 'corte', serviceIds: ['corte', 'barba'] }), 'Corte + Barba');
});
