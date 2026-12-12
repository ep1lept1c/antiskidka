import type { GiftOfferRewrite, NicheId, NichePreset, ScenarioInputs } from '../contracts';

function offer(
  id: string,
  promoLabel: string,
  promoDiscountRate: number,
  giftTitle: string,
  giftCost: number,
  perceivedValue: number,
  clientWording: string,
  adminPhrase: string,
): GiftOfferRewrite {
  return {
    id,
    promoLabel,
    promoDiscountRate,
    giftTitle,
    giftCost,
    perceivedValue,
    clientWording,
    adminPhrase,
  };
}

type PresetDefaults = NichePreset['defaults'];
type PresetSettings = Omit<PresetDefaults, 'assumptions'> & {
  assumptions: Omit<
    PresetDefaults['assumptions'],
    'giftCost' | 'giftPerceivedValue' | 'retentionShare' | 'fixedCostsMonthly' | 'selectedRewriteId'
  >;
};

// The first offer is also the starting point for the calculator and the scripts.
function preset(
  profile: Omit<NichePreset, 'defaults' | 'giftName' | 'rewrites'>,
  settings: PresetSettings,
  first: GiftOfferRewrite,
  ...others: GiftOfferRewrite[]
): NichePreset {
  return {
    ...profile,
    giftName: first.giftTitle,
    defaults: {
      ...settings,
      assumptions: {
        ...settings.assumptions,
        giftCost: first.giftCost,
        giftPerceivedValue: first.perceivedValue,
        retentionShare: 1,
        fixedCostsMonthly: null,
        selectedRewriteId: first.id,
      },
    },
    rewrites: [first, ...others],
  };
}

const salon = preset(
  {
    id: 'salon', name: 'Салон красоты', shortName: 'Салон', serviceNoun: 'визит', serviceGenitive: 'визита',
    partnerCategory: 'фотостудия', upsellName: 'укладка на брашинг',
  },
  {
    newClients: 100, avgCheck: 3000, marginRate: 0.35, repeatRate: 0.4, dormantBase: 500, discountRate: 0.15,
    assumptions: {
      discountShare: 1, proportionalCostShare: 0,
      welcomeDeltaRepeat: 0.08, welcomeCostPerClient: 30,
      upsellAttachRate: 0.2, upsellNetContribution: 400,
      referralRate: 0.06, referralCostPerClient: 20,
      reactivationRate: 0.06, reactivationCostPerContact: 0,
    },
  },
  offer('salon-care', '−15% на первый визит', 0.15, 'экспресс-уход для волос', 120, 600,
    'При первом визите мы подарим экспресс-уход для волос. Мастер подберёт состав перед мытьём головы.',
    'Заложить ещё пять минут на уход? Он уже входит в стоимость первого визита.'),
  offer('salon-sample', '−10% на окрашивание', 0.1, 'мини-набор для сохранения цвета', 180, 700,
    'После окрашивания мы подарим шампунь и маску в дорожном формате.',
    'Как часто вы моете голову? Подберём мини-набор под ваш режим.'),
  offer('salon-style', '−20% в день рождения', 0.2, 'урок быстрой укладки', 250, 1000,
    'Ко дню рождения мы покажем, как повторить салонную укладку дома за десять минут.',
    'Чем вы обычно укладываете волосы дома? Мастер покажет приём именно с этим инструментом.'),
);

export const NICHE_PRESETS: readonly NichePreset[] = [
  salon,
  preset(
    {
      id: 'clinic', name: 'Стоматологическая клиника', shortName: 'Клиника', serviceNoun: 'приём', serviceGenitive: 'приёма',
      partnerCategory: 'семейный центр', upsellName: 'набор гигиены в дорогу',
    },
    {
      newClients: 80, avgCheck: 6500, marginRate: 0.38, repeatRate: 0.55, dormantBase: 800, discountRate: 0.1,
      assumptions: {
        discountShare: 0.5, proportionalCostShare: 0.25,
        welcomeDeltaRepeat: 0.1, welcomeCostPerClient: 60,
        upsellAttachRate: 0.15, upsellNetContribution: 500,
        referralRate: 0.05, referralCostPerClient: 40,
        reactivationRate: 0.04, reactivationCostPerContact: 5,
      },
    },
    offer('clinic-brush', '−10% на первый приём', 0.1, 'щётка с защитным колпачком', 240, 650,
      'На первом приёме мы подарим зубную щётку с защитным колпачком.',
      'Положить щётку в пакет? Колпачок пригодится в поездках.'),
    offer('clinic-case', '−15% на гигиену', 0.15, 'футляр для щётки и пасты', 160, 500,
      'После гигиены мы подарим компактный футляр для щётки и пасты.',
      'Какой футляр вам удобнее взять с собой, узкий или широкий?'),
    offer('clinic-kids', '−10% на детский приём', 0.1, 'детский календарь с наклейками', 100, 350,
      'После детского приёма мы подарим календарь с наклейками для утренней и вечерней чистки зубов.',
      'Дать ребёнку выбрать календарь с животными или с планетами?'),
  ),
  preset(
    {
      id: 'coffee', name: 'Кофейня', shortName: 'Кофейня', serviceNoun: 'заказ', serviceGenitive: 'заказа',
      partnerCategory: 'книжный магазин', upsellName: 'миндальный круассан',
    },
    {
      newClients: 400, avgCheck: 450, marginRate: 0.62, repeatRate: 0.45, dormantBase: 650, discountRate: 0.1,
      assumptions: {
        discountShare: 0.65, proportionalCostShare: 0.05,
        welcomeDeltaRepeat: 0.12, welcomeCostPerClient: 10,
        upsellAttachRate: 0.25, upsellNetContribution: 130,
        referralRate: 0.08, referralCostPerClient: 10,
        reactivationRate: 0.05, reactivationCostPerContact: 0,
      },
    },
    offer('coffee-cookie', '−10% на первый заказ', 0.1, 'овсяное печенье', 20, 100,
      'К первой чашке кофе мы подарим овсяное печенье из нашей пекарни.',
      'Печенье подать к напитку или завернуть с собой?'),
    offer('coffee-shot', '−15% до полудня', 0.15, 'дополнительный шот эспрессо', 30, 100,
      'До полудня мы добавим в утренний напиток второй шот эспрессо в подарок.',
      'Сегодня сделать кофе покрепче? Второй шот за наш счёт.'),
    offer('coffee-grain', '−20% на зерно', 0.2, 'дрип-пакет другого сорта', 60, 200,
      'К пачке зерна мы подарим дрип-пакет другого сорта для домашней дегустации.',
      'Что положить на пробу, зерно с фруктовыми нотами или с шоколадными?'),
  ),
  preset(
    {
      id: 'fitness', name: 'Фитнес-студия', shortName: 'Фитнес', serviceNoun: 'тренировка', serviceGenitive: 'тренировки',
      partnerCategory: 'магазин спортивной одежды', upsellName: 'индивидуальная тренировка',
    },
    {
      newClients: 60, avgCheck: 6000, marginRate: 0.55, repeatRate: 0.5, dormantBase: 450, discountRate: 0.1,
      assumptions: {
        discountShare: 0.8, proportionalCostShare: 0.15,
        welcomeDeltaRepeat: 0.14, welcomeCostPerClient: 80,
        upsellAttachRate: 0.15, upsellNetContribution: 1200,
        referralRate: 0.1, referralCostPerClient: 80,
        reactivationRate: 0.05, reactivationCostPerContact: 5,
      },
    },
    offer('fitness-intro', '−10% на первый абонемент', 0.1, 'вводная встреча с тренером', 300, 1200,
      'К первому абонементу мы подарим встречу с тренером. Вместе выберем занятия на неделю.',
      'Когда вам удобнее встретиться с тренером, до первого занятия или после?'),
    offer('fitness-band', '−15% на продление', 0.15, 'лента для разминки', 180, 600,
      'При продлении абонемента мы подарим ленту для разминки и покажем, как с ней заниматься.',
      'Хотите выбрать ленту вместе с тренером после занятия?'),
    offer('fitness-duo', '−20% для двоих', 0.2, 'гостевой проход для друга', 400, 1500,
      'Мы подарим гостевой проход другу, с которым вы хотели бы потренироваться.',
      'Отправить ссылку для гостевой записи? Её можно переслать другу.'),
  ),
  preset(
    {
      id: 'detailing', name: 'Детейлинг-центр', shortName: 'Детейлинг', serviceNoun: 'визит', serviceGenitive: 'визита',
      partnerCategory: 'шиномонтаж', upsellName: 'защита стёкол «Антидождь»',
    },
    {
      newClients: 45, avgCheck: 10000, marginRate: 0.4, repeatRate: 0.35, dormantBase: 350, discountRate: 0.1,
      assumptions: {
        discountShare: 0.75, proportionalCostShare: 0.2,
        welcomeDeltaRepeat: 0.07, welcomeCostPerClient: 50,
        upsellAttachRate: 0.25, upsellNetContribution: 1600,
        referralRate: 0.08, referralCostPerClient: 60,
        reactivationRate: 0.06, reactivationCostPerContact: 5,
      },
    },
    offer('detailing-mats', '−10% на первый визит', 0.1, 'глубокая чистка ковриков', 260, 900,
      'В первый визит мы бесплатно почистим и высушим коврики, пока занимаемся кузовом.',
      'Включить чистку ковриков в заказ за наш счёт?'),
    offer('detailing-glass', '−15% на полировку', 0.15, 'защитное покрытие зеркал', 350, 1200,
      'После полировки мы нанесём на боковые зеркала водоотталкивающий состав в подарок.',
      'Обработать и боковые зеркала? Доплачивать за это не нужно.'),
    offer('detailing-cloth', '−10% на комплекс', 0.1, 'набор салфеток из микрофибры', 180, 600,
      'После комплексной мойки мы подарим две салфетки для ухода за салоном.',
      'Показать, какая салфетка подходит для стекла, а какая для панели?'),
  ),
  preset(
    {
      id: 'kids', name: 'Детский центр', shortName: 'Детский центр', serviceNoun: 'занятие', serviceGenitive: 'занятия',
      partnerCategory: 'магазин детских книг', upsellName: 'творческая мастерская выходного дня',
    },
    {
      newClients: 50, avgCheck: 4800, marginRate: 0.45, repeatRate: 0.6, dormantBase: 300, discountRate: 0.15,
      assumptions: {
        discountShare: 0.7, proportionalCostShare: 0.15,
        welcomeDeltaRepeat: 0.1, welcomeCostPerClient: 40,
        upsellAttachRate: 0.2, upsellNetContribution: 700,
        referralRate: 0.12, referralCostPerClient: 40,
        reactivationRate: 0.07, reactivationCostPerContact: 5,
      },
    },
    offer('kids-cards', '−15% на первое занятие', 0.15, 'набор карточек для игр дома', 140, 600,
      'После первого занятия мы подарим набор карточек, чтобы дома повторить любимую игру ребёнка.',
      'Рассказать, как сыграть всей семьёй за пять минут?'),
    offer('kids-clay', '−10% на мастер-класс', 0.1, 'набор для лепки', 200, 700,
      'К мастер-классу мы подарим материалы, чтобы дома слепить ещё одну фигурку.',
      'Какой цвет добавить в набор для дома?'),
    offer('kids-friend', '−20% для друзей', 0.2, 'приглашение на открытую мастерскую', 300, 1000,
      'Мы подарим приглашение для друга ребёнка на открытую мастерскую.',
      'Отправить вам приглашение, чтобы вы переслали его родителям друга?'),
  ),
  preset(
    {
      id: 'furniture', name: 'Мебель на заказ', shortName: 'Мебель', serviceNoun: 'заказ', serviceGenitive: 'заказа',
      partnerCategory: 'студия дизайна интерьеров', upsellName: 'внутренняя подсветка шкафа',
    },
    {
      newClients: 15, avgCheck: 120000, marginRate: 0.32, repeatRate: 0.1, dormantBase: 150, discountRate: 0.05,
      assumptions: {
        discountShare: 0.25, proportionalCostShare: 0.1,
        welcomeDeltaRepeat: 0.02, welcomeCostPerClient: 100,
        upsellAttachRate: 0.2, upsellNetContribution: 5000,
        referralRate: 0.12, referralCostPerClient: 300,
        reactivationRate: 0.02, reactivationCostPerContact: 15,
      },
    },
    offer('furniture-tray', '−5% на первый заказ', 0.05, 'органайзер по размеру ящика', 2000, 6500,
      'К первому заказу мы подарим органайзер по размеру вашего ящика. Раскладку выберем вместе.',
      'В каком ящике вам особенно пригодятся разделители? Внесём размеры в проект.'),
    offer('furniture-shelf', '−7% на шкаф', 0.07, 'дополнительная съёмная полка', 1600, 4500,
      'К шкафу мы подарим съёмную полку, которую можно переставить по высоте.',
      'В какую секцию добавить полку за наш счёт?'),
    offer('furniture-samples', '−10% на проект', 0.1, 'выезд с образцами фасадов', 2500, 7000,
      'Мы привезём образцы фасадов к вам домой за наш счёт, чтобы сравнить их при вашем освещении.',
      'Когда в комнате больше естественного света? Подберём время для показа образцов.'),
  ),
  preset(
    {
      id: 'custom', name: 'Свой бизнес', shortName: 'Свой бизнес', serviceNoun: 'визит', serviceGenitive: 'визита',
      partnerCategory: 'соседний сервис', upsellName: 'расширенный пакет обслуживания',
    },
    {
      newClients: 100, avgCheck: 5000, marginRate: 0.4, repeatRate: 0.3, dormantBase: 300, discountRate: 0.1,
      assumptions: {
        discountShare: 1, proportionalCostShare: 0,
        welcomeDeltaRepeat: 0.05, welcomeCostPerClient: 20,
        upsellAttachRate: 0.15, upsellNetContribution: 600,
        referralRate: 0.05, referralCostPerClient: 20,
        reactivationRate: 0.05, reactivationCostPerContact: 5,
      },
    },
    offer('custom-guide', '−10% на первый визит', 0.1, 'персональная памятка', 100, 500,
      'После первого визита мы подготовим для вас памятку с ответами на ваши вопросы.',
      'Что вам удобнее получить, памятку на бумаге или в мессенджере?'),
    offer('custom-call', '−15% на пакет', 0.15, 'повторная консультация', 300, 1200,
      'К пакету услуг мы подарим короткую консультацию через неделю, чтобы обсудить результат.',
      'Когда через неделю вам удобно созвониться на десять минут?'),
    offer('custom-fit', '−5% в будни', 0.05, 'индивидуальный подбор услуги', 180, 800,
      'В будни мы бесплатно разберём задачу и сравним два подходящих варианта.',
      'Выделить время, чтобы обсудить оба варианта до начала работы?'),
  ),
];

export function getPreset(id: NicheId): NichePreset {
  return NICHE_PRESETS.find((entry) => entry.id === id) ?? salon;
}

export function createInitialScenario(id: NicheId): ScenarioInputs {
  const { id: niche, defaults } = getPreset(id);
  return {
    niche,
    ...defaults,
    assumptions: { ...defaults.assumptions },
    enabledLevers: { gift: true, welcome: true, upsell: true, referral: true, reactivation: true },
  };
}
