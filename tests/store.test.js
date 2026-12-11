import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import { LocalDataStore, STORAGE_KEY, createMemoryStorage, resolveStorage } from '../js/store.js';
import { buildSeed } from '../js/demoSeed.js';
import { isOpenDay, checkInterval } from '../js/availability.js';
import { addDays } from '../js/utils.js';

const WED = () => new Date(2026, 11, 9, 16, 45); // quarta, 16:45 real (a demo usa 09:30 virtual)
const SUN = () => new Date(2026, 11, 13, 11, 0); // domingo (fechado)
const mk = (now = WED, storage = createMemoryStorage()) => new LocalDataStore({ storage, now });

test('seed: só dias abertos, sem sobreposição, um barbeiro com ~11 hoje', () => {
  for (const now of [WED, SUN]) {
    const store = mk(now);
    const today = store.todayKey;
    const all = store.getAppointments();
    assert.ok(all.every((a) => isOpenDay(a.dateKey)), 'nenhum agendamento em dia fechado');
    const rafa = all.filter((a) => a.dateKey === today && a.barberId === 'rafa');
    assert.ok(rafa.length >= 9 && rafa.length <= 12, `rafa: ${rafa.length}`);
    assert.ok(all.every((a) => a.barberId === 'rafa'), 'todo o seed é do único barbeiro');
    for (const a of all.filter((x) => x.status === 'marcado' || x.status === 'atendido')) {
      const others = all.filter((x) => x.id !== a.id);
      assert.ok(checkInterval({ barberId: a.barberId, dateKey: a.dateKey, time: a.time, duration: a.duration, appointments: others }).ok, `${a.id} ${a.dateKey} ${a.time}`);
    }
  }
});

test('seed: um atendido hoje, falta/cancelado, aniversariante único, 3 sumidos', () => {
  const store = mk();
  const today = store.getAppointments({ dateKey: store.todayKey });
  assert.equal(today.filter((a) => a.status === 'atendido').length, 1);
  assert.ok(today.some((a) => a.status === 'faltou' || a.status === 'cancelado'));
  const bdays = store.getBirthdays(0);
  assert.equal(bdays.length, 1);
  assert.equal(new Set(store.getBirthdays(7).map((c) => c.id)).size, store.getBirthdays(7).length);
  const absent = store.getAbsentClients();
  assert.equal(absent.length, 3);
  assert.ok(absent.every((c) => c.daysSince > 30));
  const attendedToday = today.filter((a) => a.status === 'atendido').map((a) => a.clientId);
  assert.ok(absent.every((c) => !attendedToday.includes(c.id)));
});

test('seed é relativo ao dia (nada de data fixa)', () => {
  const a = buildSeed('2026-12-09');
  const b = buildSeed('2027-03-10');
  assert.notDeepEqual(a.appointments.map((x) => x.dateKey), b.appointments.map((x) => x.dateKey));
  assert.ok(b.appointments.some((x) => x.dateKey === '2027-03-10'));
});

test('demoToday em dia fechado: hoje vira terça e relógio é 09:30', () => {
  const store = mk(SUN);
  const clock = store.getDemoClock();
  assert.equal(clock.todayKey, '2026-12-15');
  assert.equal(clock.realClosed, true);
  assert.equal(clock.time, '09:30');
});

test('createAppointment revalida disponibilidade e duração', () => {
  const store = mk();
  const day = addDays(store.todayKey, 1);
  const ok = store.createAppointment({ serviceIds: ['corte', 'barba'], barberId: 'duda', dateKey: day, time: '15:00', clientName: 'Teste', phone: '21977776666' });
  assert.ok(ok.ok);
  const clash = store.createAppointment({ serviceId: 'corte', barberId: 'duda', dateKey: day, time: '15:30', clientName: 'Outro', phone: '21977775555' });
  assert.equal(clash.ok, false);
  assert.equal(clash.reason, 'ocupado');
  const past = store.createAppointment({ serviceId: 'corte', barberId: 'leo', dateKey: store.todayKey, time: '09:00', clientName: 'Atrasado' });
  assert.equal(past.ok, false);
  assert.equal(past.reason, 'passou');
  const lunch = store.createAppointment({ serviceId: 'corte', barberId: 'leo', dateKey: day, time: '12:00', clientName: 'Almoço' });
  assert.equal(lunch.ok, false);
});

test('createAppointment com "Qualquer barbeiro" atribui um profissional livre', () => {
  const store = mk();
  const day = addDays(store.todayKey, 1);
  const r = store.createAppointment({ serviceId: 'corte', barberId: 'any', dateKey: day, time: '16:00', clientName: 'Qualquer', phone: '' });
  assert.ok(r.ok);
  assert.ok(CONFIG.barbers.some((b) => b.id === r.appointment.barberId));
  assert.equal(r.appointment.isNew, true);
  assert.equal(r.appointment.source, 'site');
});

test('transições de estado: só a partir de marcado', () => {
  const store = mk();
  const a = store.getAppointments({ dateKey: store.todayKey }).find((x) => x.status === 'marcado');
  assert.ok(store.updateAppointmentStatus(a.id, 'atendido').ok);
  assert.equal(store.updateAppointmentStatus(a.id, 'cancelado').ok, false);
  assert.equal(store.updateAppointmentStatus(a.id, 'inventado').ok, false);
  assert.equal(store.updateAppointmentStatus('nao-existe', 'atendido').ok, false);
});

test('KPIs reagem a criar, concluir, faltar e cancelar', () => {
  const store = mk();
  const k0 = store.getKpis();
  const today = store.getAppointments({ dateKey: store.todayKey }).filter((a) => a.status === 'marcado');
  store.updateAppointmentStatus(today[0].id, 'atendido');
  store.updateAppointmentStatus(today[1].id, 'faltou');
  store.updateAppointmentStatus(today[2].id, 'cancelado');
  const k1 = store.getKpis();
  assert.equal(k1.done, k0.done + 1);
  assert.equal(k1.missedOrCanceled, k0.missedOrCanceled + 2);
  assert.equal(k1.scheduled, k0.scheduled - 3);
  const r = store.createAppointment({ serviceId: 'sobrancelha', barberId: 'leo', dateKey: store.todayKey, time: '19:30', clientName: 'Encaixe', source: 'encaixe' });
  assert.ok(r.ok);
  assert.equal(store.getKpis().scheduled, k1.scheduled + 1);
});

test('histórico: só "atendido" conta; concluir atualiza o cliente', () => {
  const store = mk();
  const before = store.getClients().find((c) => c.id === 'c_diego');
  const appt = store.getAppointments({ dateKey: store.todayKey }).find((a) => a.clientId === 'c_diego');
  store.updateAppointmentStatus(appt.id, 'faltou');
  assert.equal(store.getClients().find((c) => c.id === 'c_diego').visits, before.visits);
  const store2 = mk();
  const appt2 = store2.getAppointments({ dateKey: store2.todayKey }).find((a) => a.clientId === 'c_diego');
  store2.updateAppointmentStatus(appt2.id, 'atendido');
  const after = store2.getClients().find((c) => c.id === 'c_diego');
  assert.equal(after.visits, before.visits + 1);
  assert.equal(after.lastVisit, store2.todayKey);
  assert.equal(after.lastService, 'Corte');
});

test('reconhecimento do cliente pelo WhatsApp (qualquer formato)', () => {
  const store = mk();
  for (const p of ['(21) 99999-0000', '5521999990000', '2199990000']) {
    const c = store.findClientByPhone(p);
    assert.ok(c, p);
    assert.equal(c.name, 'João Pereira');
    assert.equal(c.lastService, 'Corte');
    assert.equal(c.lastBarber, 'Rafa');
  }
  assert.equal(store.findClientByPhone('21900001111'), null);
  assert.equal(store.findClientByPhone(''), null);
});

test('agendar pelo site salva o cliente para reconhecer depois', () => {
  const store = mk();
  const day = addDays(store.todayKey, 2);
  store.createAppointment({ serviceId: 'barba', barberId: 'leo', dateKey: day, time: '11:00', clientName: 'Novo Cliente', phone: '(11) 98765-4321' });
  const c = store.findClientByPhone('5511987654321');
  assert.equal(c.name, 'Novo Cliente');
  assert.equal(c.hasUpcoming, true);
});

test('simulação de tempo leva um cliente para "sumidos", sem tocar na agenda', () => {
  const store = mk();
  const agendaAntes = JSON.stringify(store.getAppointments());
  const antes = store.getAbsentClients().map((c) => c.id);
  const r = store.simulateTimePassageForDemo();
  assert.ok(r.addedDays >= 1);
  const depois = store.getAbsentClients().map((c) => c.id);
  assert.ok(depois.length > antes.length);
  assert.equal(JSON.stringify(store.getAppointments()), agendaAntes);
  // quem tem horário marcado não vira sumido
  assert.ok(store.getAbsentClients().every((c) => !c.hasUpcoming));
});

test('resetDemo restaura o cenário', () => {
  const store = mk();
  const original = store.getKpis();
  const a = store.getAppointments({ dateKey: store.todayKey }).find((x) => x.status === 'marcado');
  store.updateAppointmentStatus(a.id, 'cancelado');
  store.simulateTimePassageForDemo(40);
  store.updateSettings({ loyaltyEnabled: true });
  store.resetDemo();
  assert.deepEqual(store.getKpis(), original);
  assert.equal(store.getSimulatedOffset(), 0);
  assert.equal(store.getSettings().loyaltyEnabled, false);
});

test('persistência entre instâncias (site e painel) e schemaVersion', () => {
  const storage = createMemoryStorage();
  const site = mk(WED, storage);
  const r = site.createAppointment({ serviceId: 'corte', barberId: 'rafa', dateKey: addDays(site.todayKey, 1), time: '17:00', clientName: 'Sync' });
  const painel = mk(WED, storage);
  assert.ok(painel.getAppointment(r.appointment.id));
  // versão diferente = reset automático
  const raw = JSON.parse(storage.getItem(STORAGE_KEY));
  raw.schemaVersion = 999;
  storage.setItem(STORAGE_KEY, JSON.stringify(raw));
  const fresh = mk(WED, storage);
  assert.equal(fresh.getAppointment(r.appointment.id), null);
});

test('reload() relê mudanças feitas por outra página e avisa', () => {
  const storage = createMemoryStorage();
  const a = mk(WED, storage);
  const b = mk(WED, storage);
  let events = 0;
  b.subscribe(() => events++);
  a.createAppointment({ serviceId: 'corte', barberId: 'leo', dateKey: addDays(a.todayKey, 1), time: '18:00', clientName: 'Outra aba' });
  b.reload();
  assert.equal(events, 1);
  assert.ok(b.getAppointments().some((x) => x.clientName === 'Outra aba'));
});

test('JSON corrompido no storage não quebra', () => {
  const storage = createMemoryStorage();
  storage.setItem(STORAGE_KEY, '{quebrado');
  const store = mk(WED, storage);
  assert.ok(store.getAppointments().length > 0);
});

test('fallback: storage indisponível ou cheio vira memória sem quebrar', () => {
  const bloqueado = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); }, removeItem() {} };
  assert.equal(resolveStorage(bloqueado).persistent, false);
  assert.equal(resolveStorage(null).persistent, false);
  const store = mk(WED, bloqueado);
  assert.equal(store.persistent, false);
  assert.ok(store.createAppointment({ serviceId: 'corte', barberId: 'rafa', dateKey: addDays(store.todayKey, 1), time: '17:30', clientName: 'Anônimo' }).ok);

  // storage que aceita o teste mas fica cheio depois
  let writes = 0;
  const cheio = { getItem: () => null, removeItem() {}, setItem() { if (++writes > 1) throw new Error('QuotaExceededError'); } };
  const s2 = mk(WED, cheio);
  assert.equal(s2.persistent, false);
  assert.ok(s2.getAppointments().length > 0);
});

test('updateSettings: fidelidade começa desligada', () => {
  const store = mk();
  assert.equal(store.getSettings().loyaltyEnabled, false);
  assert.equal(store.updateSettings({ loyaltyEnabled: true }).loyaltyEnabled, true);
});

test('manter conectado neste aparelho fica salvo nas configurações', () => {
  const storage = createMemoryStorage();
  const a = mk(WED, storage);
  assert.equal(a.getSettings().keepPanelOpen, false);
  a.updateSettings({ keepPanelOpen: true });
  assert.equal(mk(WED, storage).getSettings().keepPanelOpen, true);
});

test('vários serviços no mesmo horário: duração somada e nome combinado', () => {
  const store = mk();
  const day = addDays(store.todayKey, 2);
  const r = store.createAppointment({ serviceIds: ['barba', 'corte'], barberId: 'rafa', dateKey: day, time: '15:00', clientName: 'Combo', phone: '21966665555' });
  assert.ok(r.ok);
  assert.deepEqual(r.appointment.serviceIds, ['corte', 'barba']); // ordem da configuração
  assert.equal(r.appointment.serviceId, 'corte');
  assert.equal(r.appointment.duration, 55);
  // 55 min a partir das 15:00 ocupa 15:00 e 15:30
  const slots = store.getAvailableSlots({ dateKey: day, serviceIds: ['sobrancelha'], barberId: 'rafa' }).map((s) => s.time);
  assert.ok(!slots.includes('15:00') && !slots.includes('15:30'));
  assert.ok(slots.includes('16:00'));
  assert.equal(store.createAppointment({ serviceIds: [], barberId: 'rafa', dateKey: day, time: '17:00', clientName: 'Nada' }).reason, 'servico');
});
