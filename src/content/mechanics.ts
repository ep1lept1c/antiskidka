import type { MechanicSlug, StudioMechanic } from '../contracts';

function mechanic(
  slug: MechanicSlug,
  title: string,
  shortDesc: string,
  category: string,
): StudioMechanic {
  return { slug, title, shortDesc, category, url: `https://instrumenty-world.svpanov.ru/#/tool/${slug}` };
}

export const STUDIO_MECHANICS: Record<MechanicSlug, StudioMechanic> = {
  value: mechanic('value', 'Ценность предложения',
    'Подберите дополнение, которое клиент оценит, и посчитайте его себестоимость.', 'Первый визит'),
  welcome: mechanic('welcome', 'Первое знакомство',
    'Продумайте встречу нового клиента и повод вернуться.', 'Первый визит'),
  comeback: mechanic('comeback', 'Возвращение клиентов',
    'Найдите повод написать тем, кто давно не приходил.', 'Повторные визиты'),
  line: mechanic('line', 'Линейка услуг',
    'Соберите из основной услуги и дополнения два понятных варианта на выбор.', 'Средний чек'),
  sarafan: mechanic('sarafan', 'Сарафанное радио',
    'Дайте клиенту короткое приглашение, которое легко переслать знакомым.', 'Рекомендации'),
  partners: mechanic('partners', 'Партнёрства',
    'Найдите бизнес с общей аудиторией и договоритесь о пробном обмене рекомендациями.', 'Рекомендации'),
  care: mechanic('care', 'Забота после визита',
    'Уточните, как всё прошло, и предложите помощь с конкретным вопросом.', 'Повторные визиты'),
  thanks: mechanic('thanks', 'Благодарность и отзывы',
    'Поблагодарите за визит и попросите о коротком честном отзыве.', 'Обратная связь'),
};
