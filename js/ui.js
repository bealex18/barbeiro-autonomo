// Peças de interface compartilhadas (DOM): criação de elementos, ícones,
// barra de demonstração, toasts e sincronização entre páginas.

import { CONFIG } from './config.js';
import { salesWhatsappUrl } from './utils.js';
import { withBranding } from './branding.js';
import { STORAGE_KEY } from './store.js';

// h('div', { class: 'x', onclick: fn }, 'texto', filho) — texto sempre como textContent.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  whatsapp: 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.3z',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 5l-7 7 7 7',
  check: 'M4 12.5l5 5L20 6.5',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  backspace: 'M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1zM12 9l6 6M18 9l-6 6',
  clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  cake: 'M4 21h16M5 21v-7h14v7M12 14V10M12 7a1.5 1.5 0 0 0 1.5-1.5C13.5 4.5 12 3 12 3s-1.5 1.5-1.5 2.5A1.5 1.5 0 0 0 12 7zM5 17c2 1 3-1 4.7 0s2.6 1 4.6 0 3 1 4.7 0',
};

export function icon(name, size = 20) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', ICONS[name]);
  if (name === 'whatsapp') {
    path.setAttribute('fill', 'currentColor');
  } else {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2.4');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
  }
  svg.append(path);
  return svg;
}

// ---------- Barra de demonstração ----------
export function mountDemoBanner({ current, branding, config = CONFIG, base = '/' }) {
  const siteHref = withBranding(base, branding.custom);
  const painelHref = withBranding(`${base}painel/`, branding.custom);
  const salesUrl = salesWhatsappUrl(config.contact.salesWhatsapp, branding.name);

  const bar = h(
    'div',
    { class: 'demo-banner', role: 'region', 'aria-label': 'Aviso de demonstração' },
    h('p', { class: 'demo-banner__label' }, h('strong', { text: 'Demonstração comercial' }), ' · Simulação local'),
    // No site do cliente o botão só aparece com demo.showPanelLink (demonstração comercial).
    // Na versão final fica false e o barbeiro entra direto por /painel/.
    current === 'painel' || config.demo.showPanelLink
      ? h(
          'nav',
          { class: 'demo-switch', 'aria-label': 'Alternar área da demonstração' },
          h('a', { href: siteHref, 'aria-current': current === 'painel' ? null : 'page', text: 'Ver site do cliente' }),
          h('a', { href: painelHref, 'aria-current': current === 'painel' ? 'page' : null, text: 'Painel' }),
        )
      : null,
    salesUrl
      ? h('a', { class: 'demo-banner__cta', href: salesUrl, target: '_blank', rel: 'noopener noreferrer' }, icon('whatsapp', 16), 'Quero para o meu atendimento')
      : null,
  );
  document.body.prepend(bar);

  // Altura real da barra -> variável CSS (o conteúdo nunca fica escondido embaixo dela).
  const setH = () => document.documentElement.style.setProperty('--banner-h', `${bar.offsetHeight}px`);
  setH();
  if ('ResizeObserver' in window) new ResizeObserver(setH).observe(bar);
  else window.addEventListener('resize', setH);

  // No celular, recolhe ao rolar para baixo e volta ao rolar para cima.
  let lastY = window.scrollY;
  const mq = window.matchMedia('(max-width: 767px)');
  window.addEventListener(
    'scroll',
    () => {
      const y = window.scrollY;
      if (!mq.matches || y < 80) bar.classList.remove('is-collapsed');
      else if (y > lastY + 6) bar.classList.add('is-collapsed');
      else if (y < lastY - 6) bar.classList.remove('is-collapsed');
      lastY = y;
    },
    { passive: true },
  );
  return bar;
}

// ---------- Toasts ----------
let toastBox = null;
export function toast(message, type = 'info', ms = 3200) {
  if (!toastBox) {
    toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastBox);
  }
  const t = h('div', { class: `toast${type === 'error' ? ' toast--error' : ''}`, text: message });
  toastBox.append(t);
  setTimeout(() => t.remove(), ms);
}

// ---------- Sincronização entre "/" e "/painel/" ----------
export function setupSync(store, onChange) {
  store.subscribe(onChange);
  const reread = () => store.reload();
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === STORAGE_KEY) reread();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reread();
  });
  window.addEventListener('focus', reread);
  window.addEventListener('pageshow', reread);
}

export function safeSession() {
  try {
    const s = window.sessionStorage;
    const k = '__cu_probe__';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}

// Aplica nome/bairro em todo elemento marcado com data-brand (sempre textContent).
export function applyBranding(branding, config = CONFIG) {
  for (const el of document.querySelectorAll('[data-brand]')) {
    const k = el.dataset.brand;
    el.textContent = k === 'name' ? branding.name : k === 'place' ? branding.place : k === 'neighborhood' ? branding.neighborhood : el.textContent;
  }
  document.title = document.title.replace(config.shop.name, branding.name);
}

// Base do site ('/' no Netlify; funciona também se publicado numa subpasta).
export function siteBase() {
  const p = window.location.pathname;
  const i = p.indexOf('/painel/');
  if (i >= 0) return p.slice(0, i + 1);
  return p.endsWith('/') ? p : p.slice(0, p.lastIndexOf('/') + 1);
}
