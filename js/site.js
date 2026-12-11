// Site do cliente (/): seções, prévia de horários e agendamento em 3 passos.

import { CONFIG, getBarber, serviceCombo, appointmentServiceIds } from './config.js';
import { LocalDataStore } from './store.js';
import { resolveBranding } from './branding.js';
import { h, icon, mountDemoBanner, toast, setupSync, safeSession, applyBranding, siteBase } from './ui.js';
import { relativeDayLabel, shortDate, formatPhone, normalizePhone, waShareUrl, barberWhatsappUrl, bookingMessage, minToTime, timeToMin } from './utils.js';

const store = new LocalDataStore();
const branding = resolveBranding({ search: window.location.search, session: safeSession() });
const base = siteBase();

applyBranding(branding);
mountDemoBanner({ current: 'site', branding, base });
if (!store.persistent) toast('Este navegador não deixou salvar dados: a demo funciona, mas reinicia ao recarregar.', 'error', 6000);

const $ = (sel) => document.querySelector(sel);
// replaceChildren escreveria "null" como texto: filtra os vazios.
const fill = (el, ...kids) => el.replaceChildren(...kids.filter((k) => k != null && k !== false));
const barberName = (id) => getBarber(id)?.name ?? '';
// Barbeiro autônomo: com um profissional só, não existe "escolher barbeiro".
const SOLO = CONFIG.barbers.length === 1;
const solo = CONFIG.barbers[0];
const dayLabel = (key) => `${relativeDayLabel(key, store.todayKey)}, ${shortDate(key)}`;
const endTime = (time, duration) => minToTime(timeToMin(time) + duration);

// ---------- Seções estáticas a partir da configuração ----------
function renderServices() {
  const list = $('#service-list');
  list.replaceChildren(
    ...CONFIG.services.map((s) =>
      h(
        'li',
        { class: 'service-row' },
        h(
          'div',
          { class: 'service-row__info' },
          h('h3', { class: 'service-row__name' }, s.name, h('span', { class: 'service-row__dur', text: `${s.duration} min` })),
          h('p', { class: 'service-row__desc', text: s.description }),
        ),
        h('button', { class: 'btn btn--sm service-row__btn', type: 'button', onclick: () => openBooking({ serviceIds: [s.id] }), 'aria-label': `Agendar ${s.name}` }, 'Agendar'),
      ),
    ),
  );
}

const photoUrl = (b) => `${base}${b.photo}`;

function renderTeam() {
  // Barbeiro autônomo: em vez de "equipe", a foto dele e o slogan embaixo.
  const b = solo;
  $('#barber-name').textContent = b.name;
  $('#barber-bg-name').textContent = b.name;
  $('#barber-slogan').textContent = b.slogan;
  const img = $('#barber-photo');
  img.src = `${base}${b.cutout || b.photo}`;
  img.alt = b.photoAlt;
  $('#barber-specialty').textContent = b.specialty || '';
}


function renderFooter() {
  $('#footer-address').textContent = branding.custom.bairro ? `${branding.neighborhood} · seu endereço aqui` : CONFIG.shop.address;
  $('#footer-address-note').textContent = CONFIG.shop.addressNote;
  const wa = $('#footer-wa');
  wa.href = waShareUrl(`Olá, ${branding.name}! Quero marcar um horário.`);
  wa.replaceChildren(icon('whatsapp', 20), `${CONFIG.shop.whatsappDisplay} (fictício)`);
  $('#reset-demo').addEventListener('click', () => {
    if (!window.confirm('Reiniciar a demonstração? A agenda e os clientes voltam ao cenário inicial neste aparelho.')) return;
    store.resetDemo();
    toast('Demo reiniciada.');
  });
}

// ---------- Prévia: 3 próximos horários livres ----------
function nextSlots(count = 3) {
  const out = [];
  for (const key of store.getOpenDays()) {
    for (const s of store.getAvailableSlots({ dateKey: key, serviceId: 'corte', barberId: 'any' })) {
      out.push({ ...s, dateKey: key });
      if (out.length >= count) return out;
    }
  }
  return out;
}

function renderHeroSlots() {
  const box = $('#hero-slots');
  const slots = nextSlots();
  if (!slots.length) {
    box.replaceChildren(h('p', { class: 'slot-chips__empty', text: 'Agenda cheia nos próximos dias.' }));
    return;
  }
  box.replaceChildren(
    ...slots.map((s) =>
      h(
        'button',
        {
          class: 'slot-chip',
          type: 'button',
          'aria-label': `${relativeDayLabel(s.dateKey, store.todayKey)} às ${s.time}${SOLO ? '' : ` com ${barberName(s.barberId)}`}. Agendar corte.`,
          onclick: () => openBooking({ serviceIds: ['corte'], barberId: s.barberId, dateKey: s.dateKey, time: s.time }),
        },
        h('span', { class: 'slot-chip__day', text: relativeDayLabel(s.dateKey, store.todayKey) }),
        h('span', { class: 'slot-chip__time', text: s.time }),
        h('span', { class: 'slot-chip__who', text: SOLO ? 'livre' : `com ${barberName(s.barberId)}` }),
      ),
    ),
  );
}

// ---------- Agendamento ----------
const dialog = $('#booking');
const body = $('#booking-body');
const foot = $('#booking-foot');
let state = null;

function initialState(preset = {}) {
  return {
    step: preset.dateKey && preset.time ? 2 : 1,
    lookup: '',
    recognized: null,
    repeating: false,
    serviceIds: preset.serviceIds || ['corte'], // um ou mais serviços no mesmo horário
    barberId: SOLO ? solo.id : preset.barberId || 'any',
    dateKey: preset.dateKey || null,
    time: preset.time || null,
    name: '',
    phone: '',
    errors: {},
    result: null,
  };
}

function openBooking(preset) {
  state = initialState(preset);
  render();
  if (!dialog.open) dialog.showModal();
  body.scrollTop = 0;
}

dialog.querySelector('[data-close]').append(icon('close', 22));
dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
dialog.querySelector('form').addEventListener('submit', (e) => {
  e.preventDefault(); // Enter num campo nunca fecha o modal: executa a ação principal
  primaryAction();
});

function goTo(step) {
  state.step = step;
  render();
  body.scrollTop = 0;
  const heading = body.querySelector('h3');
  if (heading) heading.focus({ preventScroll: true });
}

function primaryAction() {
  if (state.step === 1) {
    // WhatsApp obrigatório já na escolha do serviço; pelo menos um serviço marcado.
    const errors = {};
    if (!normalizePhone(state.lookup)) errors.lookup = 'Informe seu WhatsApp com DDD para continuar.';
    if (!state.serviceIds.length) errors.services = 'Escolha pelo menos um serviço.';
    if (Object.keys(errors).length) {
      state.errors = errors;
      renderStep1();
      body.querySelector(errors.lookup ? '#lookup' : 'input[name="service"]')?.focus();
      return;
    }
    state.errors = {};
    goTo(2);
  }
  else if (state.step === 2) {
    ensureSelection();
    if (state.time) goTo(3);
  } else if (state.step === 3) confirmBooking();
  else dialog.close();
}

function render() {
  for (const dot of dialog.querySelectorAll('[data-step-dot]')) {
    const n = Number(dot.dataset.stepDot);
    const step = state.step === 'done' ? 4 : state.step;
    dot.classList.toggle('is-active', n === step);
    dot.classList.toggle('is-done', n < step);
    if (n === step) dot.setAttribute('aria-current', 'step');
    else dot.removeAttribute('aria-current');
  }
  if (state.step === 1) renderStep1();
  else if (state.step === 2) renderStep2();
  else if (state.step === 3) renderStep3();
  else renderDone();
}

function footButtons(...buttons) {
  foot.replaceChildren(...buttons);
}

function backBtn(to) {
  return h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => goTo(to) }, icon('back', 18), 'Voltar');
}

function continueBtn(label = 'Continuar') {
  return h('button', { class: 'btn btn--primary booking__next', type: 'submit' }, label, icon('arrow', 18));
}

// Passo 1: WhatsApp (obrigatório, reconhece quem já cortou) + serviço + barbeiro
function renderStep1() {
  const result = h('div', { class: 'recog__result', 'aria-live': 'polite' });
  const lookupError = state.errors.lookup ? h('p', { class: 'field-error', id: 'err-lookup', text: state.errors.lookup }) : null;
  const input = h('input', {
    class: 'input',
    id: 'lookup',
    type: 'tel',
    inputmode: 'tel',
    autocomplete: 'tel',
    placeholder: '(21) 99999-0000',
    required: true,
    'aria-required': 'true',
    value: state.lookup,
    'aria-invalid': state.errors.lookup ? 'true' : null,
    'aria-describedby': state.errors.lookup ? 'err-lookup' : null,
    oninput: (e) => {
      state.lookup = e.target.value;
      if (state.errors.lookup && normalizePhone(state.lookup)) {
        delete state.errors.lookup;
        lookupError?.remove();
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      }
      updateRecognition(result);
    },
  });
  const sample = h('button', {
    class: 'linklike',
    type: 'button',
    onclick: () => {
      input.value = CONFIG.demo.sampleClientPhone;
      state.lookup = input.value;
      updateRecognition(result);
    },
  }, `Testar com ${CONFIG.demo.sampleClientPhone} (cliente de exemplo)`);

  const recog = h(
    'div',
    { class: 'recog' },
    h('div', { class: 'field' }, h('label', { for: 'lookup', text: 'Seu WhatsApp (obrigatório)' }), input, lookupError, h('small', { text: 'Se você já cortou aqui, a gente lembra do seu último corte. Na demo, os dados ficam salvos só neste aparelho.' })),
    sample,
    result,
  );

  // Múltipla escolha: dá para marcar mais de um serviço no mesmo horário (ex.: Corte + Barba).
  const total = h('p', { class: 'choice-total', 'aria-live': 'polite' });
  const servicesError = h('p', { class: 'field-error', id: 'err-services' });
  const updateTotal = () => {
    const combo = serviceCombo(state.serviceIds);
    total.textContent = combo ? `Selecionado: ${combo.name} · ${combo.duration} min` : '';
    servicesError.textContent = state.errors.services || '';
    servicesError.hidden = !state.errors.services;
  };
  const services = h(
    'fieldset',
    { class: 'choice-group', 'aria-describedby': 'err-services' },
    h('legend', {}, 'Serviços ', h('span', { class: 'choice-hint', text: '(pode marcar mais de um)' })),
    ...CONFIG.services.map((s) =>
      choice('service', s.id, state.serviceIds.includes(s.id), [h('span', { class: 'choice__name', text: s.name }), h('span', { class: 'choice__meta', text: `${s.duration} min` })], (e) => {
        const others = state.serviceIds.filter((id) => id !== s.id);
        state.serviceIds = serviceCombo(e.target.checked ? [...others, s.id] : others)?.ids ?? [];
        state.repeating = false;
        if (state.serviceIds.length) delete state.errors.services;
        updateTotal();
      }, false, 'checkbox'),
    ),
    servicesError,
    total,
  );
  updateTotal();

  const barbers = h(
    'fieldset',
    { class: 'choice-group choice-group--barbers' },
    h('legend', { text: 'Barbeiro' }),
    choice('barber', 'any', state.barberId === 'any', [h('span', { class: 'choice__avatar choice__avatar--any', 'aria-hidden': 'true', text: '?' }), h('span', { class: 'choice__name', text: 'Qualquer barbeiro' }), h('span', { class: 'choice__meta', text: 'o primeiro livre' })], () => (state.barberId = 'any'), true),
    ...CONFIG.barbers.map((b) =>
      choice('barber', b.id, state.barberId === b.id, [h('img', { class: 'choice__avatar', src: photoUrl(b), width: '40', height: '40', alt: '' }), h('span', { class: 'choice__name', text: b.name }), h('span', { class: 'choice__meta', text: b.specialty })], () => (state.barberId = b.id), true),
    ),
  );

  fill(body, h('h3', { class: 'booking__h', tabindex: '-1', text: SOLO ? 'Escolha o serviço' : 'Escolha o serviço e o barbeiro' }), recog, services, SOLO ? null : barbers);
  updateRecognition(result);
  footButtons(h('span'), continueBtn());
}

function choice(name, value, checked, content, onchange, withPhoto = false, type = 'radio') {
  const id = `${name}-${value}`;
  return h(
    'label',
    { class: `choice${type === 'checkbox' ? ' choice--check' : ''}`, for: id },
    h('input', { type, name, id, value, checked, onchange }),
    h('span', { class: `choice__box${withPhoto ? ' choice__box--photo' : ''}` }, ...content),
  );
}

function updateRecognition(box) {
  const phone = normalizePhone(state.lookup);
  state.recognized = phone ? store.findClientByPhone(phone) : null;
  if (!state.lookup.trim()) return box.replaceChildren();
  if (!phone) return box.replaceChildren(h('p', { class: 'recog__hint', text: 'Digite o número com DDD.' }));
  const c = state.recognized;
  if (!c) return box.replaceChildren(h('p', { class: 'recog__hint', text: 'Número novo por aqui. Sem problema: é só escolher abaixo.' }));
  if (!c.lastServiceIds) {
    return box.replaceChildren(h('div', { class: 'welcome' }, h('p', { class: 'welcome__title', text: `Bem-vindo de volta, ${firstName(c.name)}!` })));
  }
  box.replaceChildren(
    h(
      'div',
      { class: 'welcome' },
      h('p', { class: 'welcome__title', text: `Bem-vindo de volta, ${firstName(c.name)}!` }),
      h('p', { text: `Seu último serviço foi ${c.lastService} com ${c.lastBarber}. Quer repetir?` }),
      h(
        'div',
        { class: 'welcome__actions' },
        h('button', { class: 'btn btn--primary btn--sm', type: 'button', onclick: () => repeatLast(c) }, `Repetir ${c.lastService}`),
        h('button', { class: 'btn btn--sm', type: 'button', onclick: () => box.replaceChildren(h('p', { class: 'recog__hint', text: `Beleza, ${firstName(c.name)}. Escolha abaixo.` })) }, 'Escolher outro'),
      ),
    ),
  );
}

function firstName(name) {
  return String(name).split(' ')[0];
}

function repeatLast(c) {
  state.serviceIds = c.lastServiceIds;
  state.barberId = c.lastBarberId; // sugerido; dá para trocar no passo 2
  state.repeating = true;
  state.dateKey = null;
  state.time = null;
  state.name = c.name;
  state.phone = formatPhone(c.phone);
  goTo(2); // a disponibilidade é recalculada ao montar o passo 2
}

// Garante dia e horário válidos (recalcula sempre a partir do DataStore).
function ensureSelection() {
  const days = store.getOpenDays();
  const slotsOf = (key) => store.getAvailableSlots({ dateKey: key, serviceIds: state.serviceIds, barberId: state.barberId });
  if (!state.dateKey || !days.includes(state.dateKey) || !slotsOf(state.dateKey).length) {
    state.dateKey = days.find((k) => slotsOf(k).length) || days[0];
    state.time = null;
  }
  const slots = slotsOf(state.dateKey);
  if (!slots.some((s) => s.time === state.time)) state.time = slots[0]?.time ?? null;
  state.slotBarberId = slots.find((s) => s.time === state.time)?.barberId ?? null;
  return { days, slots, slotsOf };
}

// Passo 2: dia relativo + horário
function renderStep2() {
  const { days, slots, slotsOf } = ensureSelection();
  const service = serviceCombo(state.serviceIds);

  const head = h(
    'div',
    { class: 'pick-summary' },
    h('p', {}, h('strong', { text: service.name }), ` · ${service.duration} min`),
    h('button', { class: 'linklike', type: 'button', onclick: () => goTo(1) }, 'Trocar serviço'),
  );
  const repeatNote = state.repeating ? h('p', { class: 'note-strong', text: SOLO ? `Repetindo ${service.name}.` : `Repetindo ${service.name}. ${barberName(state.barberId)} foi sugerido, mas você pode trocar.` }) : null;

  const barberRow = h(
    'div',
    { class: 'chip-row', role: 'group', 'aria-label': 'Profissional' },
    ...[{ id: 'any', name: 'Qualquer' }, ...CONFIG.barbers].map((b) =>
      h(
        'button',
        {
          class: `chip${b.photo ? '' : ' chip--text'}`,
          type: 'button',
          'aria-pressed': String(state.barberId === b.id),
          onclick: () => {
            state.barberId = b.id;
            state.time = null;
            render();
          },
        },
        b.photo ? h('img', { class: 'chip__avatar', src: photoUrl(b), width: '34', height: '34', alt: '' }) : null,
        b.name,
      ),
    ),
  );

  const dayRow = h(
    'div',
    { class: 'chip-row chip-row--days', role: 'group', 'aria-label': 'Dia' },
    ...days.map((key) => {
      const n = slotsOf(key).length;
      return h(
        'button',
        {
          class: 'chip chip--day',
          type: 'button',
          'aria-pressed': String(state.dateKey === key),
          disabled: n === 0,
          onclick: () => {
            state.dateKey = key;
            state.time = null;
            render();
          },
        },
        h('span', { class: 'chip__main', text: relativeDayLabel(key, store.todayKey) }),
        h('span', { class: 'chip__sub', text: n ? shortDate(key) : 'lotado' }),
      );
    }),
  );

  const grid = slots.length
    ? h(
        'div',
        { class: 'time-grid', role: 'group', 'aria-label': 'Horários livres' },
        ...slots.map((s) =>
          h(
            'button',
            {
              class: 'time',
              type: 'button',
              'aria-pressed': String(state.time === s.time),
              onclick: () => {
                state.time = s.time;
                render();
              },
            },
            h('span', { class: 'time__t', text: s.time }),
            state.barberId === 'any' ? h('span', { class: 'time__who', text: barberName(s.barberId) }) : null,
          ),
        ),
      )
    : h('p', { class: 'recog__hint', text: SOLO ? 'Sem horário livre nos próximos dias para esse serviço. Tente um serviço mais curto.' : 'Sem horário livre nos próximos dias para essa escolha. Tente outro barbeiro.' });

  const isToday = state.dateKey === store.todayKey;
  fill(body, 
    h('h3', { class: 'booking__h', tabindex: '-1', text: 'Escolha o dia e o horário' }),
    head,
    repeatNote,
    SOLO ? null : h('p', { class: 'mini-label', text: 'Profissional' }),
    SOLO ? null : barberRow,
    h('p', { class: 'mini-label', text: 'Dia' }),
    dayRow,
    h('p', { class: 'mini-label' }, 'Horário ', h('span', { class: 'tag tag--sim', text: 'agenda simulada' })),
    isToday ? h('p', { class: 'note', text: `Hoje a demo considera que agora são ${CONFIG.demo.virtualTime} (horário simulado).` }) : null,
    grid,
    state.time ? h('p', { class: 'selected-line' }, 'Selecionado: ', h('strong', { text: `${dayLabel(state.dateKey)} às ${state.time}` }), state.barberId === 'any' && state.slotBarberId ? ` com ${barberName(state.slotBarberId)}` : '') : null,
  );
  const next = continueBtn();
  if (!state.time) next.disabled = true;
  footButtons(backBtn(1), next);
  // Deixa visível o barbeiro e o dia escolhidos nas fileiras que rolam de lado.
  for (const row of body.querySelectorAll('.chip-row')) {
    const on = row.querySelector('[aria-pressed="true"]');
    if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - 8;
  }
}

// Passo 3: dados + resumo + confirmação
function renderStep3() {
  ensureSelection();
  const service = serviceCombo(state.serviceIds);
  if (!state.phone && normalizePhone(state.lookup)) state.phone = formatPhone(state.lookup);
  if (!state.name && state.recognized) state.name = state.recognized.name;
  const who = state.barberId === 'any' ? `${barberName(state.slotBarberId)} (escolhido automaticamente)` : barberName(state.barberId);

  const err = (k) => (state.errors[k] ? h('p', { class: 'field-error', id: `err-${k}`, text: state.errors[k] }) : null);
  const nameInput = h('input', { class: 'input', id: 'bk-name', type: 'text', autocomplete: 'name', maxlength: '40', value: state.name, 'aria-invalid': state.errors.name ? 'true' : null, 'aria-describedby': state.errors.name ? 'err-name' : null, oninput: (e) => (state.name = e.target.value) });
  const phoneInput = h('input', { class: 'input', id: 'bk-phone', type: 'tel', inputmode: 'tel', autocomplete: 'tel', placeholder: '(21) 99999-0000', value: state.phone, 'aria-invalid': state.errors.phone ? 'true' : null, 'aria-describedby': state.errors.phone ? 'err-phone' : null, oninput: (e) => (state.phone = e.target.value) });

  fill(body, 
    h('h3', { class: 'booking__h', tabindex: '-1', text: 'Seus dados' }),
    h('div', { class: 'field' }, h('label', { for: 'bk-name', text: 'Nome' }), nameInput, err('name')),
    h('div', { class: 'field' }, h('label', { for: 'bk-phone', text: 'WhatsApp' }), phoneInput, err('phone'), h('small', { text: 'Ao confirmar, o WhatsApp abre com o aviso pronto para o barbeiro. É só tocar em enviar.' })),
    h(
      'dl',
      { class: 'summary' },
      h('dt', { text: 'Serviço' }), h('dd', { text: service.name }),
      h('dt', { text: 'Profissional' }), h('dd', { text: who }),
      h('dt', { text: 'Dia e horário' }), h('dd', { text: `${dayLabel(state.dateKey)} às ${state.time}` }),
      h('dt', { text: 'Duração' }), h('dd', { text: `${service.duration} min (até ${endTime(state.time, service.duration)})` }),
    ),
  );
  footButtons(backBtn(2), continueBtn('Confirmar agendamento'));
}

function confirmBooking() {
  const errors = {};
  if (String(state.name).trim().length < 2) errors.name = 'Informe seu nome.';
  if (!normalizePhone(state.phone)) errors.phone = 'Informe um WhatsApp válido com DDD.';
  state.errors = errors;
  if (Object.keys(errors).length) {
    renderStep3();
    body.querySelector('[aria-invalid="true"]')?.focus();
    return;
  }
  const r = store.createAppointment({
    serviceIds: state.serviceIds,
    barberId: state.barberId,
    dateKey: state.dateKey,
    time: state.time,
    clientName: state.name,
    phone: state.phone,
    requirePhone: true,
    source: 'site',
  });
  if (!r.ok) {
    toast(r.message || 'Não deu para marcar. Escolha outro horário.', 'error');
    state.time = null;
    goTo(2);
    return;
  }
  state.result = r.appointment;
  // Abre o WhatsApp do barbeiro ainda dentro do clique em "Confirmar" (senão o navegador bloqueia a janela).
  window.open(notifyUrl(r.appointment), '_blank', 'noopener');
  goTo('done');
}

// Link do aviso ao barbeiro que vai atender (no "Qualquer barbeiro", o que o sistema escolheu).
function notifyUrl(a) {
  const service = serviceCombo(appointmentServiceIds(a));
  const text = bookingMessage({
    shopName: branding.name,
    barberName: barberName(a.barberId),
    clientName: a.clientName,
    phone: formatPhone(a.phone),
    serviceName: service.name,
    duration: service.duration,
    when: `${dayLabel(a.dateKey)} às ${a.time}`,
  });
  return barberWhatsappUrl(getBarber(a.barberId)?.whatsapp, text);
}

function renderDone() {
  const a = state.result;
  const service = serviceCombo(appointmentServiceIds(a));
  fill(body, 
    h(
      'div',
      { class: 'done' },
      h('span', { class: 'done__icon' }, icon('check', 36)),
      h('h3', { class: 'booking__h done__title', tabindex: '-1', text: 'Horário marcado!' }),
      h('p', { class: 'done__line' }, h('strong', { text: `${dayLabel(a.dateKey)} às ${a.time}` })),
      h('p', { class: 'done__line', text: `${service.name} com ${barberName(a.barberId)} · ${service.duration} min` }),
      h('p', { class: 'note-strong', text: `Falta só avisar ${barberName(a.barberId)}: envie a mensagem que abriu no WhatsApp.` }),
      h('a', { class: 'btn btn--dark done__wa', href: notifyUrl(a), target: '_blank', rel: 'noopener noreferrer' }, icon('whatsapp', 20), `Avisar ${barberName(a.barberId)} no WhatsApp`),
      getBarber(a.barberId)?.whatsapp ? null : h('p', { class: 'note', text: 'Demonstração: o barbeiro ainda não tem número cadastrado, então o WhatsApp abre sem destinatário.' }),
      h('p', { class: 'note', text: `Pronto, ${firstName(a.clientName)}. Da próxima vez, a gente lembra do seu último corte pelo seu WhatsApp (neste aparelho).` }),
    ),
  );
  footButtons(h('span'), h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Fechar'));
}

// ---------- Inicialização ----------
for (const btn of document.querySelectorAll('[data-book]')) btn.addEventListener('click', () => openBooking({}));
renderServices();
renderTeam();
renderFooter();
renderHeroSlots();

setupSync(store, () => {
  renderHeroSlots();
  if (dialog.open && state && state.step === 2) render();
});
