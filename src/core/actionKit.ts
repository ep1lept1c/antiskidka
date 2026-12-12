import { getPreset } from '../content/presets';
import { buildNicheScripts } from '../content/scripts';
import {
  PARAM_BOUNDS, type ActionDay, type ActionKit, type CardPrivacyMode, type ChallengePayload,
  type ChallengeQuestion, type FinancialReport, type LeverId, type ScenarioInputs, type ShareCardModel,
} from '../contracts';
import { formatInt, formatPct, formatRub, ruPlural } from './format';
import { clampNumber } from './validation';

interface Experiment {
  audience: string;
  preparation: string;
  trial: string;
  measure: string;
  check: string;
}

function experimentFor(focus: LeverId, report: FinancialReport): Experiment {
  const { niche, assumptions: a } = report.sanitizedInputs;
  const preset = getPreset(niche);
  switch (focus) {
    case 'gift': {
      const { minRetainedClients, discountedClientsCount } = report.retention;
      return {
        audience: 'новые клиенты, которым обычно предлагают акцию',
        preparation: `Проверьте материалы и время сотрудника. В расчёте один комплимент обходится в ${formatRub(a.giftCost)}.`,
        trial: 'В тестовой группе назовите полную цену и предложите подарок по скрипту. В контрольной оставьте прежнюю акцию.',
        measure: 'оплаченные первые визиты, отказы и расходы на выданные подарки',
        check: minRetainedClients === null ? 'Соберите данные об отказах перед расширением теста.'
          : `Порог в расчёте — сохранить ${formatInt(minRetainedClients)} из ${formatInt(discountedClientsCount)} клиентов по акции. Сравните доли оплат в обеих группах.`,
      };
    }
    case 'welcome':
      return {
        audience: 'клиенты после первого визита',
        preparation: 'Найдите два удобных времени для следующего визита. Подготовьте памятку с полезным советом после первого.',
        trial: 'В тестовой группе вручите памятку и предложите выбрать дату следующего визита. В контрольной завершите встречу как обычно.',
        measure: 'повторные записи, фактические оплаты и затраты на памятки',
        check: 'Проверьте, кто действительно вернулся. Назначьте дату сверки после обычного интервала между визитами.',
      };
    case 'upsell':
      return {
        audience: 'клиенты, которым подходит дополнение к основному заказу',
        preparation: `Проверьте цену и переменные расходы на дополнение «${preset.upsellName}». В расчёте с продажи остаётся ${formatRub(a.upsellNetContribution)}.`,
        trial: 'До оплаты предложите тестовой группе два варианта с итоговой ценой каждого. Контрольной покажите обычное предложение.',
        measure: 'число предложений, оплаченных дополнений и отказов от основного заказа',
        check: `Сравните долю покупок с ориентиром ${formatPct(a.upsellAttachRate)}. Проверьте, хватает ли времени на выполнение дополнений.`,
      };
    case 'referral':
      return {
        audience: 'клиенты после выполнения заказа',
        preparation: 'Сделайте карточку с примером работы, контактом и кодовым словом «Знакомство». Отведите в журнале графу для этого кода.',
        trial: 'Только в тестовой группе спросите «Есть знакомые с похожей задачей? Мы можем прислать карточку, которую удобно переслать».',
        measure: 'выданные карточки, обращения по коду, новые оплаты и затраты на благодарность',
        check: `Сверьте код с первой оплатой каждого нового клиента. Ориентир — ${formatInt(100 * a.referralRate)} новых оплат на 100 клиентов.`,
      };
    case 'reactivation':
      return {
        audience: 'давние клиенты с согласием на сообщения, без действующей записи',
        preparation: 'Удалите повторы и отписавшихся из списка. Для каждого контакта выберите повод вернуться по последнему заказу.',
        trial: 'Отправьте тестовой группе одно личное сообщение по скрипту. Контрольную оставьте без рассылки, чтобы измерить обычные возвраты.',
        measure: 'доставленные сообщения, повторные оплаты, отписки и расходы на связь',
        check: 'Вычтите долю обычных возвратов из доли возвратов после сообщения. Учтите эту кампанию один раз.',
      };
  }
}

export function generateActionKit(inputs: ScenarioInputs, report: FinancialReport): ActionKit {
  const focusLever = report.topOpportunityId;
  const scripts = buildNicheScripts(inputs, report);
  const days: ActionDay[] = [];
  const add = (title: string, detail: string, deliverable: string, relatedLever: LeverId) => {
    days.push({ dayLabel: `День ${days.length + 1}`, title, detail, deliverable, relatedLever });
  };
  if (focusLever === null) {
    add('Сверьте поток', 'Посчитайте уникальных новых клиентов за последний полный месяц.', 'Число первых оплат', 'gift');
    add('Разберите один чек', 'Вычтите из цены материалы, оплату работы и комиссии.', 'Доход с полного чека', 'gift');
    add('Оцените комплимент', 'Сравните себестоимость подарка с потерей от текущей акции.', 'Лимит расходов на подарок', 'gift');
    add('Посчитайте повторы', 'Сверьте первые и повторные оплаты одной группы клиентов.', 'Доля вернувшихся', 'welcome');
    add('Проверьте дополнение', 'Из цены дополнения вычтите все переменные расходы.', 'Доход с дополнения', 'upsell');
    add('Уточните рекомендации', 'Найдите в журнале первые оплаты по совету знакомых.', 'Число новых клиентов по рекомендации', 'referral');
    add('Пересчитайте сценарий', 'Уберите дубли в спящей базе. Введите проверенные данные и выберите только положительный вариант.', 'Обновлённый расчёт', 'reactivation');
    return { focusLever, focusHeadline: 'За семь дней проверим исходные цифры', days, scripts };
  }
  const plan = experimentFor(focusLever, report);
  const title = report.levers[focusLever].title;
  add('Выберите участников', `Аудитория — ${plan.audience}. Запишите результаты прошлой недели для сравнения.`, 'Условия отбора и исходные данные', focusLever);
  add('Подготовьте предложение', plan.preparation, 'Текст предложения и затраты на одного клиента', focusLever);
  add('Разделите поток', 'Случайно распределите участников поровну между тестовой и контрольной группами. Пометьте группу в журнале до контакта.', 'Два списка без пересечений', focusLever);
  add('Запустите проверку', plan.trial, 'Журнал контактов и ответов', focusLever);
  add('Проверьте записи', `По каждой группе отметьте ${plan.measure}. Внесите и нулевые результаты.`, 'Таблица результатов по группам', focusLever);
  add('Сверьте оплаты', plan.check, 'Подтверждённые оплаты и дата следующей сверки', focusLever);
  add('Решите, продолжать ли', 'Сравните доход за вычетом переменных расходов на одного участника в каждой группе. При убытке остановите тест. Если оплат мало, продлите наблюдение.', 'Решение и дата повторной проверки', focusLever);
  return { focusLever, focusHeadline: `Эксперимент на 7 дней — «${title}»`, days, scripts };
}

function challengeOptions(correct: number, discount: number, loss: number): [number, number, number] {
  const choices = new Set([correct, Math.round(100 * (1 + discount)), Math.round(100 * (1 + loss))]);
  // Very small or zero discounts can make two plausible answers identical.
  for (let offset = 10; choices.size < 3; offset += 10) choices.add(correct + offset);
  return [...choices].sort((a, b) => a - b) as [number, number, number];
}

export function buildChallengeQuestion(payload: ChallengePayload): ChallengeQuestion {
  const { id: niche, defaults } = getPreset(payload.niche);
  const read = (key: Exclude<keyof ChallengePayload, 'niche'>) => {
    const { min, max } = PARAM_BOUNDS[key];
    return clampNumber(payload[key], min, max, key === 'giftCost' ? defaults.assumptions.giftCost : defaults[key]);
  };
  const discountRate = read('discountRate');
  const marginRate = read('marginRate');
  const avgCheck = read('avgCheck');
  const giftCost = read('giftCost');
  // The public quiz assumes unchanged costs. It never needs private scenario fields.
  const loss = discountRate / marginRate;
  const lift = discountRate < marginRate ? discountRate / (marginRate - discountRate) : null;
  const recoverAtFullPrice = lift === null || 100 * (1 + lift) > Number.MAX_SAFE_INTEGER;
  const target = recoverAtFullPrice ? 100 * loss : 100 * (1 + lift);
  // Discard only representation noise at whole-visit boundaries (e.g. 125.00000000000001).
  const correctVisits = Math.ceil(Number(target.toPrecision(14)));
  const visits = `${formatInt(correctVisits)} ${ruPlural(correctVisits, 'визит', 'визита', 'визитов')}`;
  const setup = `Маржинальность ${formatPct(marginRate)}, скидка ${formatPct(discountRate)}. Расходы на визит прежние.`;
  const prompt = recoverAtFullPrice
    ? `${setup} Сколько дополнительных визитов по полной цене нужно, чтобы возместить потерю от 100 визитов со скидкой?`
    : `${setup} Сколько визитов со скидкой нужно, чтобы получить столько же маржинального дохода, сколько от 100 по полной цене?`;
  const revealText = recoverAtFullPrice
    ? `Потеря на каждом визите — ${formatPct(loss, { decimals: 1 })} маржинального дохода. ${lift === null ? 'Нарастить объём по этой цене не поможет. ' : ''}Нужно ещё ${visits} по полной цене.`
    : `Скидка забирает ${formatPct(loss, { decimals: 1 })} маржинального дохода. Чтобы сохранить доход от 100 визитов, потребуется ${visits}.`;
  return {
    payload: { niche, discountRate, marginRate, avgCheck, giftCost },
    prompt, options: challengeOptions(correctVisits, discountRate, loss), correctVisits,
    lossSharePct: Math.round(100 * loss),
    extraVisitsPct: Math.round(100 * (recoverAtFullPrice ? loss : lift)), revealText,
  };
}

export function buildShareCardModel(
  inputs: ScenarioInputs, report: FinancialReport, mode: CardPrivacyMode = 'percent-only',
): ShareCardModel {
  const { perVisit, retention, topOpportunityId, sanitizedInputs } = report;
  const threshold = retention.thresholdRatio;
  const details = {
    nicheLabel: getPreset(inputs.niche).name,
    headlineFact: 'маржинального дохода с визита забирает скидка',
    subFact: perVisit.discountMakesLoss
      ? 'С такого визита ничего не остаётся на покрытие постоянных расходов.'
      : 'Сравните цену акции с себестоимостью подарка и проверьте, сколько клиентов нужно сохранить.',
    discountPct: Math.round(sanitizedInputs.discountRate * 100),
    marginPct: Math.round(sanitizedInputs.marginRate * 100),
    lossSharePct: perVisit.lossShare === null ? null : Math.round(perVisit.lossShare * 100),
    requiredLiftPct: perVisit.requiredVolumeLift === null ? null : Math.round(perVisit.requiredVolumeLift * 100),
    minRetainedOf100: threshold !== null && threshold <= 1 ? Math.ceil(Number((100 * threshold).toPrecision(14))) : null,
    topLeverTitle: topOpportunityId ? report.levers[topOpportunityId].title : 'Сначала проверьте исходные данные',
    footerLabel: 'Бизнес пА-новому',
  };
  if (mode !== 'with-rubles') return { mode: 'percent-only', ...details };
  return {
    mode, ...details,
    monthlyDiscountDrainFormatted: formatRub(report.monthlyDiscountDrain, { compact: true }),
    twelveCohortPotentialFormatted: formatRub(report.totalTwelveCohortDelta, { signed: true, compact: true }),
  };
}
