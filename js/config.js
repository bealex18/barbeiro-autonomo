// Configuração central da demonstração.
// Versão para BARBEIRO AUTÔNOMO: uma cadeira, um barbeiro.
// Tudo que muda de um barbeiro para outro fica aqui: nome, endereço,
// expediente, serviços, foto/slogan e contato comercial.
// Este arquivo é importado pelo navegador e pelos testes do Node (sem DOM).

export const CONFIG = Object.freeze({
  shop: {
    name: 'Rafa Barbeiro',
    neighborhood: 'Méier',
    city: 'Rio de Janeiro',
    address: 'Rua Dias da Cruz, 000 · Méier, Rio de Janeiro',
    addressNote: 'Endereço fictício da demonstração',
    // WhatsApp FICTÍCIO do barbeiro. Nunca é usado como destinatário:
    // o botão do rodapé abre https://wa.me/?text=... sem número.
    whatsappDisplay: '(21) 90000-0000',
  },

  // 0 = domingo ... 6 = sábado. Terça a sábado.
  hours: {
    openDays: [2, 3, 4, 5, 6],
    open: '09:00',
    close: '20:00',
    breaks: [{ start: '12:00', end: '13:00', label: 'Almoço' }],
  },

  slotStepMinutes: 30,

  services: [
    { id: 'corte', name: 'Corte', duration: 30, description: 'Máquina e tesoura, com acabamento na navalha.' },
    { id: 'barba', name: 'Barba', duration: 25, description: 'Barba aparada e contornada na navalha.' },
    { id: 'corte-barba', name: 'Corte + Barba', duration: 50, description: 'Corte e barba no mesmo horário.' },
    { id: 'degrade', name: 'Degradê', duration: 40, description: 'Degradê na máquina, do zero até a altura que você pedir.' },
    { id: 'pezinho', name: 'Pezinho', duration: 10, description: 'Acerto da nuca e das costeletas entre um corte e outro.' },
    { id: 'sobrancelha', name: 'Sobrancelha', duration: 10, description: 'Limpeza da sobrancelha na navalha.' },
  ],

  // Um barbeiro só. O código aceita mais de um (vira a versão "barbearia"),
  // mas com um só o site esconde a escolha de profissional e o painel mostra uma coluna.
  // photo: avatar quadrado (painel). cutout: recorte de fundo transparente da seção
  // "Seu barbeiro" (.webp ou .png com transparência). Caminhos relativos à raiz do site.
  barbers: [
    {
      id: 'rafa',
      name: 'Rafa',
      specialty: 'Degradê, navalha e barba',
      slogan: 'Uma cadeira, um barbeiro e o seu horário garantido.',
      photo: 'assets/img/barbeiro-rafa.webp',
      cutout: 'assets/img/barbeiro-solo.webp',
      photoAlt: 'Rafa, barbeiro, sorrindo, de avental preto, com tesoura e pente na mão',
    },
  ],

  // Decisão do dono do projeto: sem preço nas telas do cliente.
  // Mantido aqui para uso futuro; nenhuma tela lê preço enquanto for false.
  showPrices: false,

  // Cartão fidelidade: chave opcional, desligada por padrão (editável no painel).
  loyaltyEnabled: false,
  loyaltyGoal: 10,

  contact: {
    // Número REAL do vendedor (B2B), só dígitos com DDI, ex.: '5521999999999'.
    // Vazio = o botão "Quero para o meu atendimento" fica oculto.
    salesWhatsapp: '',
  },

  demo: {
    schemaVersion: 1,
    virtualTime: '09:30', // "agora" simulado sobre o dia da demo
    horizonDays: 7, // dias abertos mostrados à frente (contando hoje)
    absentDays: 30, // mais que isso sem vir = cliente sumido
    pin: '1234',
    sampleClientPhone: '(21) 99999-0000', // cliente de exemplo para testar o reconhecimento
    // Botão "Ver site do cliente / Painel" no topo do site do cliente.
    // true na demonstração comercial (quem apresenta alterna entre as duas telas).
    // false na versão final: o site não mostra o painel e o barbeiro entra por /painel/.
    showPanelLink: true,
  },

  limits: {
    nameMax: 28,
    neighborhoodMax: 24,
  },
});

export const ACTIVE_STATUSES = Object.freeze(['marcado', 'atendido']);
export const STATUSES = Object.freeze(['marcado', 'atendido', 'cancelado', 'faltou']);

export function getService(id, config = CONFIG) {
  return config.services.find((s) => s.id === id) || null;
}

export function getBarber(id, config = CONFIG) {
  return config.barbers.find((b) => b.id === id) || null;
}
