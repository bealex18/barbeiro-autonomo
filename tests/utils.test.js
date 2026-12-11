import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, formatPhone, sanitizeText, salesWhatsappUrl, salesMessage, waShareUrl, barberWhatsappUrl, bookingMessage, relativeDayLabel, timeToMin, minToTime } from '../js/utils.js';

test('normalizePhone: com/sem 55, com/sem nono dígito, pontuação', () => {
  const canon = '21999990000';
  for (const v of ['(21) 99999-0000', '21999990000', '5521999990000', '+55 21 99999-0000', '552199990000', '2199990000', ' 21 9 9999 0000 ']) {
    assert.equal(normalizePhone(v), canon, v);
  }
});

test('normalizePhone: inválidos viram vazio', () => {
  for (const v of ['', null, undefined, '123', '21 3333-4444', 'abc', '219999900001234']) {
    assert.equal(normalizePhone(v), '', String(v));
  }
});

test('normalizePhone: DDD 55 sem DDI não é confundido com o DDI', () => {
  assert.equal(normalizePhone('55999990000'), '55999990000');
});

test('formatPhone', () => {
  assert.equal(formatPhone('5521999990000'), '(21) 99999-0000');
});

test('sanitizeText: acentos, espaços, controles, tamanho e padrão', () => {
  assert.equal(sanitizeText('Barbearia do João', 28, 'X'), 'Barbearia do João');
  assert.equal(sanitizeText('  Barbearia   do\tJoão \n', 28, 'X'), 'Barbearia do João');
  assert.equal(sanitizeText('João', 28, 'X'), 'João'); // NFC
  assert.equal(sanitizeText('Zé\u0000\u0007​‮ Corte', 28, 'X'), 'Zé Corte');
  assert.equal(sanitizeText('<script>alert(1)</script>', 28, 'X'), 'scriptalert(1)/script');
  assert.equal(sanitizeText('', 28, 'Padrão'), 'Padrão');
  assert.equal(sanitizeText('   ', 28, 'Padrão'), 'Padrão');
  assert.equal(sanitizeText(undefined, 28, 'Padrão'), 'Padrão');
  const longo = 'Barbearia Muito Comprida do Seu Zé da Esquina';
  const out = sanitizeText(longo, 28, 'X');
  assert.ok(Array.from(out).length <= 28);
  assert.equal(out, 'Barbearia Muito Comprida do');
  assert.equal(Array.from(sanitizeText('ãããããããããããããããããããããããããããããããã', 24, 'X')).length, 24);
  assert.equal(sanitizeText('Vila Nova Conceição do Norte', 24, 'X'), 'Vila Nova Conceição do');
  assert.equal(sanitizeText('Vila Nova Conceição Norte', 24, 'X'), 'Vila Nova Conceição');
  assert.equal(sanitizeText('Corte & Cia "Ltda"', 28, 'X'), 'Corte & Cia "Ltda"');
});

test('salesWhatsappUrl usa encodeURIComponent e some sem número', () => {
  const url = salesWhatsappUrl('55 (21) 98888-7777', 'Barbearia do João & Filhos');
  assert.ok(url.startsWith('https://wa.me/5521988887777?text='));
  const text = decodeURIComponent(url.split('?text=')[1]);
  assert.equal(text, salesMessage('Barbearia do João & Filhos'));
  assert.ok(!url.includes(' '));
  assert.ok(url.includes('%26')); // & codificado
  assert.equal(salesWhatsappUrl('', 'X'), '');
});

test('waShareUrl não tem número de destino', () => {
  const url = waShareUrl('Oi, tudo bem? #1');
  assert.ok(url.startsWith('https://wa.me/?text='));
  assert.equal(decodeURIComponent(url.split('?text=')[1]), 'Oi, tudo bem? #1');
});

test('relativeDayLabel', () => {
  assert.equal(relativeDayLabel('2026-12-09', '2026-12-09'), 'Hoje');
  assert.equal(relativeDayLabel('2026-12-10', '2026-12-09'), 'Amanhã');
  assert.equal(relativeDayLabel('2026-12-12', '2026-12-09'), 'Sábado');
});

test('timeToMin / minToTime', () => {
  assert.equal(timeToMin('09:30'), 570);
  assert.equal(minToTime(570), '09:30');
});

test('barberWhatsappUrl: com número abre a conversa do barbeiro; sem número, sem destinatário', () => {
  const text = bookingMessage({ shopName: 'Cadeira Um', barberName: 'Vini', clientName: 'João & Cia', phone: '(21) 99999-0000', serviceName: 'Corte', duration: 30, when: 'Hoje, 11/12 às 09:30' });
  assert.match(text, /^Olá, Vini! Novo agendamento pelo site da Cadeira Um:/);
  assert.match(text, /Serviço: Corte \(30 min\)/);
  const url = barberWhatsappUrl('55 (21) 98888-7777', text);
  assert.ok(url.startsWith('https://wa.me/5521988887777?text='));
  assert.equal(decodeURIComponent(url.split('text=')[1]), text);
  assert.equal(barberWhatsappUrl('', text), waShareUrl(text));
});
