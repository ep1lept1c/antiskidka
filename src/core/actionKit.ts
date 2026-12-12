import { getPreset } from '../content/presets';
import { buildNicheScripts } from '../content/scripts';
import {
  PARAM_BOUNDS,
  type ActionDay,
  type ActionKit,
  type CardPrivacyMode,
  type ChallengePayload,
  type ChallengeQuestion,
  type FinancialReport,
  type LeverId,
  type ScenarioInputs,
  type ShareCardModel,
} from '../contracts';
import { ceilTolerant } from './finance';
import { formatInt, formatPct, formatRub, ruPlural } from './format';
import { clampNumber } from './validation';

/**
 * Formats a fraction as percentage while preserving real precision up to 2 decimal places
 * (e.g., 0.15 -> "15 %", 0.146 -> "14,6 %", 0.1496 -> "14,96 %").
 */
export function formatExactPct(fraction: number): string {
  const pct = Number((fraction * 100).toPrecision(12));
  if (Math.abs(pct - Math.round(pct)) <= 1e-6) {
    return formatPct(fraction, { decimals: 0 });
  }
  const tenths = pct * 10;
  if (Math.abs(tenths - Math.round(tenths)) <= 1e-5) {
    return formatPct(fraction, { decimals: 1 });
  }
  return formatPct(fraction, { decimals: 2 });
}

/**
 * Converts a finite nonnegative JS number into an exact decimal rational num / 10^scale
 * via its shortest decimal representation, avoiding binary floating-point rounding drift.
 */
function toExactDecimal(value: number): { num: bigint; scale: number } {
  const s = Number(value.toPrecision(12)).toString().toLowerCase();
  const [coeff = '0', expPart] = s.split('e');
  const exp = expPart ? parseInt(expPart, 10) : 0;
  const dotIdx = coeff.indexOf('.');
  const digits = dotIdx === -1 ? coeff : coeff.slice(0, dotIdx) + coeff.slice(dotIdx + 1);
  const fracDigits = dotIdx === -1 ? 0 : coeff.length - dotIdx - 1;
  const totalShift = exp - fracDigits;
  if (totalShift >= 0) {
    return { num: BigInt(digits) * 10n ** BigInt(totalShift), scale: 0 };
  }
  return { num: BigInt(digits), scale: -totalShift };
}

function ceilDivBigInt(num: bigint, den: bigint): bigint {
  return (num + den - 1n) / den;
}

interface Experiment {
  audience: string;
  preparation: string;
  trial: string;
  measure: string;
  check: string;
}

function experimentFor(focus: LeverId, report: FinancialReport, privateSafe = false): Experiment {
  const { niche, assumptions: a } = report.sanitizedInputs;
  const preset = getPreset(niche);
  switch (focus) {
    case 'gift': {
      const { minRetainedClients, discountedClientsCount, expectedAffectedClients, thresholdRatio } =
        report.retention;
      const isIntegerCohort =
        discountedClientsCount > 0 &&
        Math.abs(expectedAffectedClients - discountedClientsCount) <= 1e-6;
      const checkText = privateSafe
        ? 'Сравните долю оплат в тестовой и контрольной группах с порогом удержания из расчёта.'
        : isIntegerCohort && minRetainedClients !== null
          ? `Порог в расчёте\u00A0— сохранить ${formatInt(minRetainedClients)} из ${formatInt(discountedClientsCount)} клиентов по акции. Сравните доли оплат в обеих группах.`
          : thresholdRatio !== null && thresholdRatio <= 1
            ? `Порог в расчёте\u00A0— удержать не менее ${formatInt(ceilTolerant(100 * thresholdRatio))}\u00A0% клиентов по акции. Сравните доли оплат в обеих группах.`
            : 'Соберите данные об отказах перед расширением теста.';
      return {
        audience: 'новые клиенты, которым обычно предлагают акцию',
        preparation: privateSafe
          ? 'Проверьте материалы, упаковку и время сотрудника на подготовку комплимента.'
          : `Проверьте материалы и время сотрудника. В расчёте один комплимент обходится в ${formatRub(a.giftCost)}.`,
        trial:
          'В тестовой группе назовите полную цену и предложите подарок по скрипту. В контрольной оставьте прежнюю акцию.',
        measure: 'оплаченные первые визиты, отказы и расходы на выданные подарки',
        check: checkText,
      };
    }
    case 'welcome':
      return {
        audience: 'клиенты после первого визита',
        preparation:
          'Найдите два удобных времени для следующего визита. Подготовьте памятку с полезным советом после первого.',
        trial:
          'В тестовой группе вручите памятку и предложите выбрать дату следующего визита. В контрольной завершите встречу как обычно.',
        measure: 'повторные записи, фактические оплаты и затраты на памятки',
        check:
          'Проверьте, кто действительно вернулся. Назначьте дату сверки после обычного интервала между визитами.',
      };
    case 'upsell':
      return {
        audience: 'клиенты, которым подходит дополнение к основному заказу',
        preparation: privateSafe
          ? `Проверьте цену, состав и время выполнения дополнения «${preset.upsellName}».`
          : `Проверьте цену и переменные расходы на дополнение «${preset.upsellName}». В расчёте с продажи остаётся ${formatRub(a.upsellNetContribution)}.`,
        trial:
          'До оплаты предложите тестовой группе два варианта с итоговой ценой каждого. Контрольной покажите обычное предложение.',
        measure: 'число предложений, оплаченных дополнений и отказов от основного заказа',
        check: privateSafe
          ? 'Сравните долю оплаченных дополнений с плановой. Проверьте, хватает ли времени на их выполнение.'
          : `Сравните долю покупок с ориентиром ${formatPct(a.upsellAttachRate)}. Проверьте, хватает ли времени на выполнение дополнений.`,
      };
    case 'referral':
      return {
        audience: 'клиенты после выполнения заказа',
        preparation:
          'Сделайте карточку с примером работы, контактом и кодовым словом «Знакомство». Отведите в журнале графу для этого кода.',
        trial:
          'Только в тестовой группе спросите «Есть знакомые с похожей задачей? Мы можем прислать карточку, которую удобно переслать».',
        measure: 'выданные карточки, обращения по коду, новые оплаты и затраты на благодарность',
        check: privateSafe
          ? 'Сверьте код с первой оплатой каждого нового клиента и сравните с плановой долей рекомендаций.'
          : `Сверьте код с первой оплатой каждого нового клиента. Ориентир\u00A0— ${formatInt(100 * a.referralRate)} новых оплат на 100 клиентов.`,
      };
    case 'reactivation':
      return {
        audience: 'давние клиенты с согласием на сообщения, без действующей записи',
        preparation:
          'Удалите повторы и отписавшихся из списка. Для каждого контакта выберите повод вернуться по последнему заказу.',
        trial:
          'Отправьте тестовой группе одно личное сообщение по скрипту. Контрольную оставьте без рассылки, чтобы измерить обычные возвраты.',
        measure: 'доставленные сообщения, повторные оплаты, отписки и расходы на связь',
        check:
          'Вычтите долю обычных возвратов из доли возвратов после сообщения. Учтите эту кампанию один раз.',
      };
  }
}

export function generateActionKit(
  inputs: ScenarioInputs,
  report: FinancialReport,
  options?: { privateSafe?: boolean },
): ActionKit {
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
  const plan = experimentFor(focusLever, report, Boolean(options?.privateSafe));
  const title = report.levers[focusLever].title;
  add('Выберите участников', `Аудитория\u00A0— ${plan.audience}. Запишите результаты прошлой недели для сравнения.`, 'Условия отбора и исходные данные', focusLever);
  add('Подготовьте предложение', plan.preparation, 'Текст предложения и затраты на одного клиента', focusLever);
  add('Разделите поток', 'Случайно распределите участников поровну между тестовой и контрольной группами. Пометьте группу в журнале до контакта.', 'Два списка без пересечений', focusLever);
  add('Запустите проверку', plan.trial, 'Журнал контактов и ответов', focusLever);
  add('Проверьте записи', `По каждой группе отметьте ${plan.measure}. Внесите и нулевые результаты.`, 'Таблица результатов по группам', focusLever);
  add('Сверьте оплаты', plan.check, 'Подтверждённые оплаты и дата следующей сверки', focusLever);
  add('Решите, продолжать ли', 'Сравните доход за вычетом переменных расходов на одного участника в каждой группе. При убытке остановите тест. Если оплат мало, продлите наблюдение.', 'Решение и дата повторной проверки', focusLever);
  return { focusLever, focusHeadline: `Эксперимент на 7 дней\u00A0— «${title}»`, days, scripts };
}

function challengeOptions(correct: number, discount: number, loss: number): [number, number, number] {
  const choices = new Set([correct, Math.round(100 * (1 + discount)), Math.round(100 * (1 + loss))]);
  for (let offset = 10; choices.size < 3; offset += 10) choices.add(correct + offset);
  return [...choices].sort((a, b) => a - b) as [number, number, number];
}

export function buildChallengeQuestion(payload: ChallengePayload): ChallengeQuestion {
  const { id: niche, defaults } = getPreset(payload.niche);
  const read = (key: Exclude<keyof ChallengePayload, 'niche'>) => {
    const { min, max } = PARAM_BOUNDS[key];
    return clampNumber(
      payload[key],
      min,
      max,
      key === 'giftCost' ? defaults.assumptions.giftCost : defaults[key],
    );
  };
  const discountRate = read('discountRate');
  const marginRate = read('marginRate');
  const avgCheck = read('avgCheck');
  const giftCost = read('giftCost');

  // Exact BigInt decimal rational math eliminates binary floating-point ceiling errors (P1-A)
  const dDec = toExactDecimal(discountRate);
  const mDec = toExactDecimal(marginRate);
  const commonScale = Math.max(dDec.scale, mDec.scale);
  const dNum = dDec.num * 10n ** BigInt(commonScale - dDec.scale);
  const mNum = mDec.num * 10n ** BigInt(commonScale - mDec.scale);
  const diffNum = mNum - dNum;

  const loss = discountRate / marginRate;
  const exactVisitsBig =
    diffNum > 0n
      ? ceilDivBigInt(100n * mNum, diffNum)
      : ceilDivBigInt(100n * dNum, mNum);
  const recoverAtFullPrice =
    diffNum <= 0n || exactVisitsBig > BigInt(Number.MAX_SAFE_INTEGER);
  const correctVisits = recoverAtFullPrice
    ? Number(ceilDivBigInt(100n * dNum, mNum))
    : Number(exactVisitsBig);
  const lift = diffNum > 0n ? Number(dNum) / Number(diffNum) : null;

  const visits = `${formatInt(correctVisits)} ${ruPlural(correctVisits, 'визит', 'визита', 'визитов')}`;
  const setup = `Маржинальность ${formatExactPct(marginRate)}, скидка ${formatExactPct(discountRate)}. Расходы на визит прежние.`;
  const prompt = recoverAtFullPrice
    ? `${setup} Сколько дополнительных визитов по полной цене нужно, чтобы возместить потерю от 100 визитов со скидкой?`
    : `${setup} Сколько визитов со скидкой нужно, чтобы получить столько же маржинального дохода, сколько от 100 по полной цене?`;
  const revealText = recoverAtFullPrice
    ? `Потеря на каждом визите\u00A0— ${formatPct(loss, { decimals: 1 })} маржинального дохода. ${lift === null ? 'Нарастить объём по этой цене не поможет. ' : ''}Нужно ещё ${visits} по полной цене.`
    : `Скидка забирает ${formatPct(loss, { decimals: 1 })} маржинального дохода. Чтобы сохранить доход от 100 визитов, потребуется ${visits}.`;
  return {
    payload: { niche, discountRate, marginRate, avgCheck, giftCost },
    prompt,
    options: challengeOptions(correctVisits, discountRate, loss),
    correctVisits,
    lossSharePct: Math.round(100 * loss),
    extraVisitsPct: Math.round(100 * (recoverAtFullPrice || lift === null ? loss : lift)),
    revealText,
  };
}

export function buildShareCardModel(
  inputs: ScenarioInputs,
  report: FinancialReport,
  mode: CardPrivacyMode = 'percent-only',
): ShareCardModel {
  const { perVisit, retention, topOpportunityId, sanitizedInputs } = report;
  const threshold = retention.thresholdRatio;
  const details = {
    nicheLabel: getPreset(inputs.niche).name,
    headlineFact: 'маржинального дохода с визита забирает скидка',
    subFact: perVisit.discountMakesLoss
      ? perVisit.discountBreaksEvenZero
        ? 'Такой визит проходит ровно в\u00A0ноль\u00A0— на покрытие постоянных расходов не\u00A0остаётся ничего.'
        : 'Каждый такой визит уходит в\u00A0минус\u00A0— объём продаж только увеличивает убыток.'
      : 'Сравните цену акции с себестоимостью подарка и проверьте, сколько клиентов нужно сохранить.',
    discountPctLabel: formatExactPct(sanitizedInputs.discountRate),
    marginPctLabel: formatExactPct(sanitizedInputs.marginRate),
    discountPct: Math.round(sanitizedInputs.discountRate * 100),
    marginPct: Math.round(sanitizedInputs.marginRate * 100),
    discountBreaksEvenZero: perVisit.discountBreaksEvenZero,
    lossSharePct: perVisit.lossShare === null ? null : Math.round(perVisit.lossShare * 100),
    requiredLiftPct:
      perVisit.requiredVolumeLift === null ? null : Math.round(perVisit.requiredVolumeLift * 100),
    minRetainedOf100:
      threshold !== null && threshold <= 1 && !retention.impossibleToBreakEven
        ? ceilTolerant(100 * threshold, 1e-11)
        : null,
    topLeverTitle: topOpportunityId
      ? report.levers[topOpportunityId].title
      : 'Сначала проверьте исходные данные',
    footerLabel: 'Бизнес пА-новому',
  };
  if (mode !== 'with-rubles') return { mode: 'percent-only', ...details };
  return {
    mode,
    ...details,
    monthlyDiscountDrainFormatted: formatRub(report.monthlyDiscountDrain, { compact: true }),
    twelveCohortPotentialFormatted: formatRub(report.totalTwelveCohortDelta, {
      signed: true,
      compact: true,
    }),
  };
}
