// Painel do barbeiro (/painel/): PIN, KPIs, agenda, sumidos, aniversariantes,
// simulação didática e configurações. Tudo lido e escrito via DataStore.

import { CONFIG, getService, getBarber } from './config.js';
import { LocalDataStore } from './store.js';
import { resolveBranding, withBranding } from './branding.js';
import { checkInterval, gridTimes } from './availability.js';
import { h, icon, mountDemoBanner, toast, setupSync, safeSession, applyBranding, siteBase } from './ui.js';
import { relativeDayLabel, shortDate, minToTime, timeToMin, waShareUrl, formatPhone } from './utils.js';

const store = new LocalDataStore();
const session = safeSession();
const branding = resolveBranding({ search: window.location.search, session });
const base = siteBase();
const $ = (sel) => document.querySelector(sel);
const UNLOCK_KEY = 'cadeiraum.painel';

applyBranding(branding);
mountDemoBanner({ current: 'painel', branding, base });

const ui = {
  // Filtro da tabela: 'all' ou id do barbeiro. No celular começa num barbeiro só (coluna inteira na tela).
  barberId: window.matchMedia('(max-width: 767px)').matches ? CONFIG.barbers[0].id : 'all',
  dateKey: store.todayKey,
  highlightId: new URLSearchParams(window.location.search).get('ag'),
};

const barberName = (id) => getBarber(id)?.name ?? '';
const firstName = (n) => String(n).split(' ')[0];
const siteUrl = () => `${window.location.origin}${withBranding(base, branding.custom)}`;

// ---------- PIN ----------
let pin = '';
function isUnlocked() {
  if (store.getSettings().keepPanelOpen) return true;
  try {
    return session?.getItem(UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}
function unlock() {
  const keep = $('#keep-open');
  if (keep?.checked) store.updateSettings({ keepPanelOpen: true });
  try {
    session?.setItem(UNLOCK_KEY, '1');
  } catch {
    /* sem sessão: vale só nesta página */
  }
  $('#gate').hidden = true;
  $('#app').hidden = false;
  startApp();
}
function renderDots() {
  [...$('#pin-dots').children].forEach((d, i) => d.classList.toggle('is-on', i < pin.length));
  $('#pin-status').textContent = `${pin.length} de 4 dígitos`;
}
function pressDigit(d) {
  if (pin.length >= 4) return;
  pin += d;
  $('#pin-error').textContent = '';
  renderDots();
  if (pin.length === 4) {
    if (pin === CONFIG.demo.pin) unlock();
    else {
      $('#pin-error').textContent = 'PIN errado. Na demo, o PIN é 1234.';
      pin = '';
      setTimeout(renderDots, 150);
    }
  }
}
function backspace() {
  pin = pin.slice(0, -1);
  renderDots();
}
function buildKeypad() {
  const pad = $('#keypad');
  for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del']) {
    if (k === '') pad.append(h('span', { class: 'keypad__blank', 'aria-hidden': 'true' }));
    else if (k === 'del') pad.append(h('button', { class: 'keypad__key keypad__key--del', type: 'button', 'aria-label': 'Apagar', onclick: backspace }, icon('backspace', 26)));
    else pad.append(h('button', { class: 'keypad__key', type: 'button', onclick: () => pressDigit(k), text: k }));
  }
  document.addEventListener('keydown', (e) => {
    if (!$('#gate').hidden && /^[0-9]$/.test(e.key)) pressDigit(e.key);
    if (!$('#gate').hidden && e.key === 'Backspace') backspace();
  });
  $('#quick-enter').addEventListener('click', unlock);
  renderDots();
}

// ---------- KPIs ----------
function renderKpis() {
  const k = store.getKpis();
  const items = [
    ['Na agenda hoje', k.scheduled, ''],
    ['Atendidos hoje', k.done, ''],
    ['Faltas e cancelados', k.missedOrCanceled, k.missedOrCanceled ? 'kpi--alert' : ''],
    ['Clientes sumidos', k.absent, k.absent ? 'kpi--alert' : ''],
  ];
  $('#kpis').replaceChildren(...items.map(([label, value, cls]) => h('li', { class: `kpi ${cls}` }, h('span', { class: 'kpi__value', text: String(value) }), h('span', { class: 'kpi__label', text: label }))));
}

// ---------- Agenda em tabela: linhas = horários, colunas = barbeiros ----------
const photoUrl = (b) => `${base}${b.photo}`;
const STATUS_LABEL = { marcado: 'Marcado', atendido: 'Atendido', faltou: 'Faltou', cancelado: 'Cancelado' };
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function visibleBarbers() {
  return ui.barberId === 'all' ? CONFIG.barbers : CONFIG.barbers.filter((b) => b.id === ui.barberId);
}

function renderFilters() {
  const days = store.getOpenDays();
  if (!days.includes(ui.dateKey)) ui.dateKey = days[0];
  $('#day-tabs').replaceChildren(
    ...days.map((key) =>
      h(
        'button',
        { class: 'day-btn', type: 'button', 'aria-pressed': String(ui.dateKey === key), onclick: () => ((ui.dateKey = key), renderAgenda()) },
        h('span', { class: 'day-btn__main', text: relativeDayLabel(key, store.todayKey) }),
        h('span', { class: 'day-btn__sub', text: shortDate(key) }),
      ),
    ),
  );
  const options = [{ id: 'all', name: 'Todos' }, ...CONFIG.barbers];
  $('#barber-tabs').replaceChildren(
    ...options.map((b) =>
      h('button', { class: 'seg__btn', type: 'button', 'aria-pressed': String(ui.barberId === b.id), onclick: () => ((ui.barberId = b.id), renderAgenda()), text: b.name }),
    ),
  );
  // Um barbeiro só: não tem filtro de barbeiro.
  $('#barber-tabs').hidden = CONFIG.barbers.length === 1;
  $('#agenda-day').textContent = `${relativeDayLabel(ui.dateKey, store.todayKey)}, ${shortDate(ui.dateKey)}`;
}

function renderAgenda() {
  renderFilters();
  const clock = store.getDemoClock();
  const isToday = ui.dateKey === clock.todayKey;
  const isPastDay = ui.dateKey < clock.todayKey;
  const step = CONFIG.slotStepMinutes;
  const dayAppts = store.getAppointments({ dateKey: ui.dateKey });
  const all = store.getAppointments();
  const bdayToday = new Set(store.getBirthdays(0).map((c) => c.id));
  const minDur = Math.min(...CONFIG.services.map((s) => s.duration));
  const barbers = visibleBarbers();
  const covered = Object.fromEntries(barbers.map((b) => [b.id, 0]));
  const inBreak = (m) => CONFIG.hours.breaks.find((b) => m >= timeToMin(b.start) && m < timeToMin(b.end));

  const thead = h(
    'thead',
    {},
    h(
      'tr',
      {},
      h('th', { scope: 'col', class: 'sched__corner', text: 'Horário' }),
      ...barbers.map((b) => {
        const n = dayAppts.filter((a) => a.barberId === b.id && a.status === 'marcado').length;
        return h(
          'th',
          { scope: 'col', class: 'sched__barber' },
          h('img', { class: 'sched__avatar', src: photoUrl(b), width: '40', height: '40', alt: '' }),
          h('span', { class: 'sched__bname' }, h('strong', { text: b.name }), h('small', { text: `${n} ${n === 1 ? 'marcado' : 'marcados'}` })),
        );
      }),
    ),
  );

  const rows = [];
  for (const t of gridTimes()) {
    const m = timeToMin(t);
    const isNowRow = isToday && clock.minutes >= m && clock.minutes < m + step;
    const past = isPastDay || (isToday && m < clock.minutes);
    const brk = inBreak(m);
    const tr = h('tr', { class: `${isNowRow ? 'is-now' : ''}${past ? ' is-past' : ''}${brk ? ' is-break' : ''}`.trim() || null });
    tr.append(
      h('th', { scope: 'row', class: 'sched__time' }, h('span', { text: t }), isNowRow ? h('span', { class: 'sched__now', 'aria-label': `Agora · ${clock.time} (simulado)` }, h('span', { text: 'Agora' }), h('span', { text: '(simulado)' })) : null),
    );
    for (const b of barbers) {
      if (covered[b.id] > 0) {
        covered[b.id]--;
        continue;
      }
      const startsHere = dayAppts.filter((a) => a.barberId === b.id && timeToMin(a.time) >= m && timeToMin(a.time) < m + step);
      const active = startsHere.find((a) => a.status === 'marcado' || a.status === 'atendido');
      if (active) {
        const span = Math.max(1, Math.ceil((timeToMin(active.time) - m + active.duration) / step));
        covered[b.id] = span - 1;
        tr.append(h('td', { rowspan: String(span), class: 'sched__cell' }, apptCell(active, bdayToday)));
        continue;
      }
      if (brk) {
        tr.append(h('td', { class: 'sched__cell sched__cell--break', text: brk.label }));
        continue;
      }
      const closed = startsHere.filter((a) => a.status === 'cancelado' || a.status === 'faltou');
      const free = checkInterval({ barberId: b.id, dateKey: ui.dateKey, time: t, duration: minDur, appointments: all }).ok;
      tr.append(
        h(
          'td',
          { class: `sched__cell${free ? ' sched__cell--free' : ''}` },
          ...closed.map((a) => closedLine(a)),
          free
            ? past
              ? h('span', { class: 'sched__muted', text: 'Livre' })
              : h('button', { class: 'fit-btn', type: 'button', 'aria-label': `Encaixar com ${b.name} às ${t}`, onclick: () => openFit(b.id, t) }, '+ Encaixar')
            : null,
        ),
      );
    }
    rows.push(tr);
  }

  const caption = h('caption', { class: 'visually-hidden', text: `Agenda de ${relativeDayLabel(ui.dateKey, store.todayKey)}, ${shortDate(ui.dateKey)}, por barbeiro` });
  $('#sched').replaceChildren(caption, thead, h('tbody', {}, ...rows));
  $('#sched').classList.toggle('sched--single', barbers.length === 1);

  if (ui.highlightId) {
    const el = document.querySelector(`[data-appt="${ui.highlightId}"]`);
    if (el) {
      el.classList.add('is-flash');
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
      ui.highlightId = null;
    }
  }
}

function apptCell(a, bdayToday) {
  const service = getService(a.serviceId);
  const isNew = a.isNew && a.status === 'marcado';
  const tags = [];
  if (isNew) tags.push(h('span', { class: 'tag tag--red', text: 'Novo' }));
  if (a.status === 'atendido') tags.push(h('span', { class: 'tag status--atendido', text: 'Atendido' }));
  if (bdayToday.has(a.clientId) && ui.dateKey === store.todayKey) tags.push(h('span', { class: 'tag badge-bday' }, icon('cake', 13), 'Aniversário'));
  return h(
    'button',
    { class: `appt appt--${a.status}${isNew ? ' appt--new' : ''}`, type: 'button', 'data-appt': a.id, onclick: () => openDetail(a.id), 'aria-label': `${a.clientName}, ${service?.name}, ${a.time}. ${STATUS_LABEL[a.status]}. Abrir detalhes.` },
    h('span', { class: 'appt__name', text: a.clientName }),
    h('span', { class: 'appt__meta', text: `${a.time}–${minToTime(timeToMin(a.time) + a.duration)} · ${service?.name ?? ''}` }),
    tags.length ? h('span', { class: 'appt__tags' }, ...tags) : null,
  );
}

// Cancelado/faltou: nome riscado, etiqueta fora do risco; o horário segue livre.
function closedLine(a) {
  return h(
    'button',
    { class: 'closed-line', type: 'button', 'data-appt': a.id, onclick: () => openDetail(a.id) },
    h('span', { class: 'is-struck', text: firstName(a.clientName) }),
    h('span', { class: `tag status--${a.status}`, text: STATUS_LABEL[a.status] }),
  );
}

// ---------- Detalhe do atendimento (ações) ----------
function openDetail(id) {
  const a = store.getAppointment(id);
  if (!a) return;
  const service = getService(a.serviceId);
  const client = store.getClients().find((c) => c.id === a.clientId);
  const settings = store.getSettings();
  const closed = a.status === 'cancelado' || a.status === 'faltou';
  const bday = store.getBirthdays(0).some((c) => c.id === a.clientId) && a.dateKey === store.todayKey;

  $('#appt-title').textContent = a.clientName;
  $('#appt-sub').textContent = `${barberName(a.barberId)} · ${relativeDayLabel(a.dateKey, store.todayKey)}, ${shortDate(a.dateKey)} · ${a.time}–${minToTime(timeToMin(a.time) + a.duration)}`;

  const tags = [h('span', { class: `tag status--${a.status}`, text: STATUS_LABEL[a.status] })];
  if (a.isNew && a.status === 'marcado') tags.push(h('span', { class: 'tag tag--red', text: 'Novo' }));
  if (bday) tags.push(h('span', { class: 'tag badge-bday' }, icon('cake', 13), 'Aniversário hoje'));
  if (a.source === 'site') tags.push(h('span', { class: 'tag', text: 'Marcado pelo site' }));
  if (a.source === 'encaixe') tags.push(h('span', { class: 'tag', text: 'Encaixe' }));

  const rows = [
    ['Serviço', `${service?.name ?? a.serviceId} (${a.duration} min)`],
    ['WhatsApp', a.phone ? formatPhone(a.phone) : 'Não informado'],
    ['Histórico', client?.visits ? `${client.visits} ${client.visits === 1 ? 'corte' : 'cortes'} · último: ${client.lastService} com ${client.lastBarber}` : 'Primeira vez'],
  ];
  if (settings.loyaltyEnabled && client) rows.push(['Fidelidade', `${client.visits % CONFIG.loyaltyGoal}/${CONFIG.loyaltyGoal} cortes`]);

  $('#appt-body').replaceChildren(
    ...[
      h('div', { class: 'appt__tags' }, ...tags),
      h('dl', { class: 'detail' }, ...rows.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])),
      closed ? h('p', { class: 'card__note', text: 'Esse horário foi liberado e pode receber encaixe.' }) : null,
    ].filter(Boolean),
  );

  const close = h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => $('#appt-dialog').close() }, 'Fechar');
  $('#appt-foot').replaceChildren(
    ...(a.status === 'marcado'
      ? [
          h('button', { class: 'btn btn--dark btn--block', type: 'button', onclick: () => setStatus(a, 'atendido') }, icon('check', 18), 'Concluir atendimento'),
          h('button', { class: 'btn', type: 'button', onclick: () => setStatus(a, 'faltou') }, 'Marcar falta'),
          h('button', { class: 'btn btn--danger', type: 'button', onclick: () => setStatus(a, 'cancelado') }, 'Cancelar'),
          close,
        ]
      : [close]),
  );
  $('#appt-dialog').showModal();
}

function setStatus(a, status) {
  if (status === 'cancelado' && !window.confirm(`Cancelar o horário de ${a.clientName} às ${a.time}? O horário volta a ficar livre.`)) return;
  const r = store.updateAppointmentStatus(a.id, status);
  if (!r.ok) return toast('Não deu para mudar esse atendimento.', 'error');
  $('#appt-dialog').close();
  const msg = {
    atendido: `${firstName(a.clientName)}: atendimento concluído e salvo no histórico.`,
    faltou: `${firstName(a.clientName)} marcado como falta. Horário liberado.`,
    cancelado: `Horário das ${a.time} cancelado e liberado.`,
  };
  toast(msg[status]);
}

// ---------- Encaixe ----------
const fit = { time: null, barberId: null };
function openFit(barberId, time) {
  fit.time = time;
  fit.barberId = barberId;
  const all = store.getAppointments();
  const options = CONFIG.services.filter((s) => checkInterval({ barberId, dateKey: ui.dateKey, time, duration: s.duration, appointments: all, now: store.nowRef() }).ok);
  if (!options.length) return toast('Nenhum serviço cabe inteiro nesse horário.', 'error');
  $('#fit-sub').textContent = `${barberName(barberId)} · ${relativeDayLabel(ui.dateKey, store.todayKey)}, ${shortDate(ui.dateKey)} às ${time}`;
  $('#fit-service').replaceChildren(...options.map((s) => h('option', { value: s.id, text: `${s.name} (${s.duration} min)` })));
  $('#fit-name').value = '';
  $('#fit-phone').value = '';
  $('#fit-error').textContent = '';
  $('#fit-dialog').showModal();
  $('#fit-name').focus();
}
function saveFit(e) {
  e.preventDefault();
  const r = store.createAppointment({
    serviceId: $('#fit-service').value,
    barberId: fit.barberId,
    dateKey: ui.dateKey,
    time: fit.time,
    clientName: $('#fit-name').value,
    phone: $('#fit-phone').value,
    source: 'encaixe',
  });
  if (!r.ok) {
    $('#fit-error').textContent = r.message || 'Não deu para encaixar.';
    return;
  }
  $('#fit-dialog').close();
  toast(`Encaixe salvo: ${r.appointment.clientName} às ${r.appointment.time} com ${barberName(fit.barberId)}.`);
}

// ---------- Sumidos e aniversariantes ----------
function renderAbsent() {
  const list = store.getAbsentClients();
  if (!list.length) {
    $('#absent-list').replaceChildren(h('li', { class: 'people__empty', text: 'Ninguém sumido agora. Use a simulação didática abaixo para ver como funciona.' }));
    return;
  }
  $('#absent-list').replaceChildren(
    ...list.map((c) => {
      const msg = `Fala, ${firstName(c.name)}! Aqui é da ${branding.name}. Faz ${c.daysSince} dias do seu último corte. Bora deixar o visual em dia? Marca seu horário por aqui: ${siteUrl()}`;
      return h(
        'li',
        { class: 'person' },
        h('div', { class: 'person__info' }, h('p', { class: 'person__name', text: c.name }), h('p', { class: 'person__meta', text: `${c.daysSince} dias sem vir · último: ${c.lastService} com ${c.lastBarber}` })),
        h('a', { class: 'btn btn--sm btn--dark person__wa', href: waShareUrl(msg), target: '_blank', rel: 'noopener noreferrer' }, icon('whatsapp', 18), 'Chamar no WhatsApp'),
      );
    }),
  );
}

function renderBirthdays() {
  const list = store.getBirthdays(7);
  if (!list.length) {
    $('#bday-list').replaceChildren(h('li', { class: 'people__empty', text: 'Nenhum aniversariante nos próximos 7 dias.' }));
    return;
  }
  $('#bday-list').replaceChildren(
    ...list.map((c) => {
      const when = c.inDays === 0 ? 'Hoje' : c.inDays === 1 ? 'Amanhã' : `Em ${c.inDays} dias`;
      const msg = `Parabéns, ${firstName(c.name)}! A equipe da ${branding.name} deseja um ótimo aniversário.`;
      return h(
        'li',
        { class: 'person' },
        h('div', { class: 'person__info' }, h('p', { class: 'person__name' }, c.name, ' ', h('span', { class: 'tag tag--yellow', text: when }))),
        h('a', { class: 'btn btn--sm person__wa', href: waShareUrl(msg), target: '_blank', rel: 'noopener noreferrer' }, icon('whatsapp', 18), 'Mandar parabéns'),
      );
    }),
  );
}

// ---------- Simulação e configurações ----------
function renderSim() {
  const off = store.getSimulatedOffset();
  $('#sim-status').textContent = off ? `Tempo simulado: +${off} dias na contagem de "dias sem vir".` : 'Sem simulação de tempo ativa.';
  $('#sim-clear').hidden = !off;
}

function renderSettings() {
  $('#loyalty-toggle').checked = store.getSettings().loyaltyEnabled;
}

function renderAll() {
  renderKpis();
  renderAgenda();
  renderAbsent();
  renderBirthdays();
  renderSim();
  renderSettings();
}

let started = false;
function startApp() {
  if (started) return;
  started = true;
  const clock = store.getDemoClock();
  $('#sim-clock').replaceChildren(icon('clock', 16), `Horário simulado: ${clock.time}`);
  if (clock.realClosed) {
    const note = $('#closed-note');
    note.hidden = false;
    note.textContent = `Hoje não tem atendimento (abre de terça a sábado). A demo mostra o próximo dia aberto, ${shortDate(clock.todayKey)}, como "Hoje".`;
  }
  const cfg = document.querySelector('a[href="#config"]');
  cfg.prepend(icon('gear', 18));

  if (ui.highlightId) {
    const a = store.getAppointment(ui.highlightId);
    if (a) {
      ui.dateKey = a.dateKey;
      if (ui.barberId !== 'all') ui.barberId = a.barberId;
    } else {
      ui.highlightId = null;
    }
    // Limpa o ?ag= da URL (mantém nome e bairro).
    window.history.replaceState(null, '', withBranding(window.location.pathname, branding.custom));
  }

  $('#logout').addEventListener('click', () => {
    store.updateSettings({ keepPanelOpen: false });
    try {
      session?.removeItem(UNLOCK_KEY);
    } catch {
      /* ignora */
    }
    window.location.reload();
  });
  $('#sim-advance').addEventListener('click', () => {
    const before = new Set(store.getAbsentClients().map((c) => c.id));
    const r = store.simulateTimePassageForDemo();
    const added = store.getAbsentClients().filter((c) => !before.has(c.id));
    toast(added.length ? `+${r.addedDays} dias simulados: ${added.map((c) => firstName(c.name)).join(', ')} entrou em "Clientes sumidos".` : `+${r.addedDays} dias simulados.`);
  });
  $('#sim-clear').addEventListener('click', () => {
    store.clearTimeSimulation();
    toast('Simulação de tempo desligada.');
  });
  $('#loyalty-toggle').addEventListener('change', (e) => {
    store.updateSettings({ loyaltyEnabled: e.target.checked });
    toast(e.target.checked ? 'Cartão fidelidade ligado.' : 'Cartão fidelidade desligado.');
  });
  $('#reset-demo').addEventListener('click', () => {
    if (!window.confirm('Reiniciar a demonstração? A agenda, os clientes e a simulação voltam ao cenário inicial neste aparelho.')) return;
    store.resetDemo();
    ui.dateKey = store.todayKey;
    toast('Demo reiniciada.');
  });
  $('#fit-form').addEventListener('submit', saveFit);
  $('#fit-cancel').addEventListener('click', () => $('#fit-dialog').close());

  if (!store.persistent) toast('Este navegador não deixou salvar dados: a demo funciona, mas reinicia ao recarregar.', 'error', 6000);
  setupSync(store, renderAll);
  renderAll();
}

// ---------- Início ----------
buildKeypad();
if (isUnlocked()) unlock();
