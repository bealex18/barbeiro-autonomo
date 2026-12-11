// Dados derivados (puros): histórico do cliente, clientes sumidos,
// aniversariantes e KPIs do dia. Só "atendido" conta como corte concluído.

import { CONFIG, getBarber, appointmentServiceIds, appointmentServiceName } from './config.js';
import { addDays, daysBetween } from './utils.js';
import { isActive } from './availability.js';

const byDateTimeDesc = (a, b) => (a.dateKey + a.time < b.dateKey + b.time ? 1 : -1);

export function clientHistory(clientId, appointments) {
  return appointments.filter((a) => a.clientId === clientId && a.status === 'atendido').sort(byDateTimeDesc);
}

// refKey = data de referência para "sumido" (hoje + dias simulados).
export function deriveClients(clients, appointments, { todayKey, offsetDays = 0, config = CONFIG }) {
  // A passagem de tempo simulada só adianta o relógio da contagem de dias;
  // quem tem horário marcado (de hoje em diante) não é considerado sumido.
  const refKey = addDays(todayKey, offsetDays);
  return clients.map((c) => {
    const history = clientHistory(c.id, appointments);
    const last = history[0] || null;
    const hasUpcoming = appointments.some((a) => a.clientId === c.id && a.status === 'marcado' && a.dateKey >= todayKey);
    const daysSince = last ? daysBetween(last.dateKey, refKey) : null;
    return {
      ...c,
      visits: history.length,
      history,
      lastVisit: last ? last.dateKey : null,
      lastService: last ? appointmentServiceName(last, config) : null,
      lastServiceId: last ? last.serviceId : null,
      lastServiceIds: last ? appointmentServiceIds(last) : null,
      lastBarberId: last ? last.barberId : null,
      lastBarber: last ? getBarber(last.barberId, config)?.name : null,
      daysSince,
      isAbsent: last !== null && daysSince > config.demo.absentDays && !hasUpcoming,
      hasUpcoming,
    };
  });
}

export function absentClients(derived) {
  return derived.filter((c) => c.isAbsent).sort((a, b) => b.daysSince - a.daysSince);
}

// Dias até o próximo cliente (sem horário marcado) virar "sumido".
export function daysUntilNextAbsent(derived, config = CONFIG) {
  let min = Infinity;
  for (const c of derived) {
    if (c.isAbsent || c.lastVisit === null || c.hasUpcoming) continue;
    min = Math.min(min, config.demo.absentDays + 1 - c.daysSince);
  }
  return Number.isFinite(min) ? Math.max(1, min) : null;
}

// Aniversariantes de hoje e dos próximos `days` dias.
export function birthdays(clients, todayKey, days = 7) {
  const out = [];
  for (let i = 0; i <= days; i++) {
    const md = addDays(todayKey, i).slice(5);
    for (const c of clients) if (c.birthday === md) out.push({ ...c, inDays: i });
  }
  return out;
}

export function computeKpis(appointments, derived, todayKey) {
  const today = appointments.filter((a) => a.dateKey === todayKey);
  return {
    scheduled: today.filter((a) => a.status === 'marcado').length,
    done: today.filter((a) => a.status === 'atendido').length,
    missedOrCanceled: today.filter((a) => a.status === 'faltou' || a.status === 'cancelado').length,
    absent: derived.filter((c) => c.isAbsent).length,
    activeToday: today.filter(isActive).length,
  };
}
