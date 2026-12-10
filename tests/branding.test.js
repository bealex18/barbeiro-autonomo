import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveBranding, withBranding, SESSION_KEY } from '../js/branding.js';
import { createMemoryStorage } from '../js/store.js';
import { CONFIG } from '../js/config.js';

test('sem parâmetros: valores padrão', () => {
  const b = resolveBranding({ search: '', session: createMemoryStorage() });
  assert.equal(b.name, CONFIG.shop.name);
  assert.equal(b.neighborhood, CONFIG.shop.neighborhood);
  assert.equal(b.place, 'Méier · Rio de Janeiro');
  assert.equal(b.query, '');
});

test('?nome= e ?bairro= com acentos e espaços codificados', () => {
  const b = resolveBranding({ search: '?nome=Barbearia%20do%20Jo%C3%A3o&bairro=Tijuca', session: createMemoryStorage() });
  assert.equal(b.name, 'Barbearia do João');
  assert.equal(b.neighborhood, 'Tijuca');
  assert.equal(b.place, 'Tijuca');
});

test('limites de tamanho e HTML vira texto', () => {
  const nome = encodeURIComponent('<img src=x onerror=alert(1)> Barbearia Gigantesca do Bairro');
  const bairro = encodeURIComponent('Vila Nova Conceição do Norte Extremo');
  const b = resolveBranding({ search: `?nome=${nome}&bairro=${bairro}`, session: createMemoryStorage() });
  assert.ok(Array.from(b.name).length <= 28);
  assert.ok(Array.from(b.neighborhood).length <= 24);
  assert.ok(!b.name.includes('<'));
});

test('vazio ou só espaços/controles: volta ao padrão', () => {
  const b = resolveBranding({ search: '?nome=%20%00%0A&bairro=', session: createMemoryStorage() });
  assert.equal(b.name, CONFIG.shop.name);
  assert.equal(b.neighborhood, CONFIG.shop.neighborhood);
});

test('persiste na sessão e URL nova sobrescreve', () => {
  const session = createMemoryStorage();
  resolveBranding({ search: '?nome=Barbearia%20A&bairro=Mooca', session });
  assert.equal(resolveBranding({ search: '', session }).name, 'Barbearia A');
  const b = resolveBranding({ search: '?nome=Barbearia%20B', session });
  assert.equal(b.name, 'Barbearia B');
  assert.equal(b.neighborhood, CONFIG.shop.neighborhood); // URL nova substitui tudo
  assert.equal(resolveBranding({ search: '', session }).name, 'Barbearia B');
});

test('sessão adulterada é revalidada', () => {
  const session = createMemoryStorage();
  session.setItem(SESSION_KEY, JSON.stringify({ nome: 'x'.repeat(200), bairro: 42 }));
  const b = resolveBranding({ search: '', session });
  assert.equal(Array.from(b.name).length, 28);
  assert.equal(b.neighborhood, CONFIG.shop.neighborhood);
});

test('sessão indisponível não quebra', () => {
  const ruim = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.equal(resolveBranding({ search: '?nome=Z%C3%A9', session: ruim }).name, 'Zé');
  assert.equal(resolveBranding({ search: '', session: ruim }).name, CONFIG.shop.name);
});

test('withBranding propaga nome e bairro nos links', () => {
  const custom = { nome: 'Barbearia do João', bairro: 'Tijuca' };
  assert.equal(withBranding('/painel/', custom), '/painel/?nome=Barbearia+do+Jo%C3%A3o&bairro=Tijuca');
  assert.equal(withBranding('/painel/', { nome: null, bairro: null }), '/painel/');
  assert.equal(withBranding('/painel/', custom, { ag: 'ag_1' }), '/painel/?nome=Barbearia+do+Jo%C3%A3o&bairro=Tijuca&ag=ag_1');
});
