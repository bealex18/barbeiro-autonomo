// Cenário de exemplo da demonstração (puro).
// Todas as datas são OFFSETS relativos a demoToday, nunca datas fixas,
// e sempre caem em dias abertos.

import { CONFIG, serviceCombo } from './config.js';
import { addDays } from './utils.js';
import { openDaysFrom, openDayAtLeastDaysAgo } from './availability.js';

// [id, nome, telefone canônico, aniversário relativo a hoje (dias) ]
const CLIENTS = [
  ['c_joao', 'João Pereira', '21999990000', 140],
  ['c_bruno', 'Bruno Santos', '21988110001', 60],
  ['c_diego', 'Diego Almeida', '21988110002', 95],
  ['c_felipe', 'Felipe Rocha', '21988110003', 130],
  ['c_gustavo', 'Gustavo Lima', '21988110004', 170],
  ['c_henrique', 'Henrique Souza', '21988110005', 0], // aniversariante de hoje (único)
  ['c_igor', 'Igor Martins', '21988110006', 200],
  ['c_kaua', 'Kauã Ribeiro', '21988110007', 230],
  ['c_lucas', 'Lucas Fernandes', '21988110008', 260],
  ['c_matheus', 'Matheus Araújo', '21988110009', 290],
  ['c_paulo', 'Paulo Cardoso', '21988110010', 45],
  ['c_rodrigo', 'Rodrigo Barros', '21988110011', 80],
  ['c_sergio', 'Sérgio Nunes', '21988110012', 115],
  ['c_thiago', 'Thiago Moreira', '21988110013', 150],
  ['c_vinicius', 'Vinícius Dias', '21988110014', 185],
  ['c_wesley', 'Wesley Castro', '21988110015', 215],
  ['c_yuri', 'Yuri Teixeira', '21988110016', 245],
  ['c_alexandre', 'Alexandre Melo', '21988110017', 275],
  ['c_caio', 'Caio Batista', '21988110018', 305],
  ['c_daniel', 'Daniel Correia', '21988110019', 335],
  ['c_eduardo', 'Eduardo Pinto', '21988110020', 20],
  ['c_leandro', 'Leandro Costa', '21988110021', 50],
  // Clientes sumidos (> 30 dias sem vir, sem horário marcado)
  ['c_marcos', 'Marcos Vieira', '21988110022', 100],
  ['c_renato', 'Renato Gomes', '21988110023', 160],
  ['c_fabio', 'Fábio Monteiro', '21988110024', 220],
];

// Barbeiro autônomo: uma cadeira só, todo mundo marca com o mesmo barbeiro.
const B = CONFIG.barbers[0].id;

// Agenda de hoje: [clienteId, hora, serviço (ou lista de serviços), status]
const TODAY = [
  ['c_bruno', '09:00', 'corte', 'atendido'],
  ['c_diego', '09:30', 'corte', 'marcado'],
  ['c_felipe', '10:30', ['corte', 'barba'], 'marcado'],
  ['c_gustavo', '11:30', 'sobrancelha', 'marcado'],
  ['c_henrique', '13:00', 'corte', 'marcado'],
  ['c_paulo', '13:30', 'corte', 'faltou'],
  ['c_igor', '14:00', 'corte', 'marcado'],
  ['c_wesley', '15:00', 'corte', 'cancelado'],
  ['c_kaua', '15:30', 'corte', 'marcado'],
  ['c_lucas', '16:30', 'barba', 'marcado'],
  ['c_matheus', '18:00', ['corte', 'barba'], 'marcado'],
];

// Próximos dias abertos: [índice do dia aberto (1 = amanhã), clienteId, hora, serviço]
const UPCOMING = [
  [1, 'c_alexandre', '10:00', 'corte'],
  [1, 'c_caio', '11:00', 'barba'],
  [1, 'c_daniel', '14:00', 'corte'],
  [2, 'c_rodrigo', '09:00', 'corte'],
];

// Histórico (atendidos): [clienteId, dias atrás (mínimo), serviço]
const HISTORY = [
  ['c_joao', 12, 'corte'],
  ['c_joao', 33, 'corte'],
  ['c_joao', 56, 'corte'],
  ['c_eduardo', 20, 'corte'],
  ['c_eduardo', 44, 'corte'],
  ['c_leandro', 25, ['corte', 'barba']],
  ['c_bruno', 27, 'corte'],
  ['c_diego', 22, 'corte'],
  ['c_felipe', 28, ['corte', 'barba']],
  ['c_henrique', 24, 'corte'],
  ['c_igor', 21, 'corte'],
  ['c_sergio', 26, ['corte', 'barba']],
  ['c_marcos', 35, 'corte'],
  ['c_marcos', 62, 'corte'],
  ['c_renato', 48, 'barba'],
  ['c_renato', 75, ['corte', 'barba']],
  ['c_fabio', 62, 'corte'],
  ['c_fabio', 90, 'corte'],
];

const HISTORY_TIMES = ['09:00', '10:00', '11:00', '14:00', '15:30', '17:00', '18:30'];

function mmdd(key) {
  return key.slice(5);
}

export function buildSeed(todayKey, config = CONFIG) {
  const clients = CLIENTS.map(([id, name, phone, bday]) => ({
    id,
    name,
    phone,
    birthday: mmdd(addDays(todayKey, bday)),
    createdAt: 'seed',
  }));
  const byId = Object.fromEntries(clients.map((c) => [c.id, c]));

  let n = 0;
  const make = (clientId, barberId, key, time, services, status, source = 'seed') => {
    const combo = serviceCombo(services, config);
    const c = byId[clientId];
    return {
      id: `seed_${++n}`,
      clientId,
      clientName: c.name,
      phone: c.phone,
      serviceId: combo.ids[0],
      serviceIds: combo.ids,
      barberId,
      dateKey: key,
      time,
      duration: combo.duration,
      status,
      source,
      isNew: false,
      createdAt: 'seed',
    };
  };

  const appointments = [];
  for (const [cid, time, svc, status] of TODAY) appointments.push(make(cid, B, todayKey, time, svc, status));

  const ahead = openDaysFrom(todayKey, 4, config);
  for (const [idx, cid, time, svc] of UPCOMING) appointments.push(make(cid, B, ahead[idx], time, svc, 'marcado'));

  HISTORY.forEach(([cid, daysAgo, svc], i) => {
    const key = openDayAtLeastDaysAgo(todayKey, daysAgo, config);
    appointments.push(make(cid, B, key, HISTORY_TIMES[i % HISTORY_TIMES.length], svc, 'atendido'));
  });

  return { clients, appointments };
}
