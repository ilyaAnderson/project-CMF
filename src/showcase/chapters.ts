export const coastEnd = .112;

export const budsExplodeStart = .291;
export const budsExplodeEnd = .41;
export const handoffStart = budsExplodeEnd;
export const phoneLightFull = .483;
export const phoneLightFadeStart = .613;
export const phoneLightFadeEnd = .652;
export const phoneReveal = .462;
export const watchReveal = .910;
export const collectionReveal = .984;

export const budParts = [
  { start: budsExplodeStart, stop: .307, offset: -1.60, node: 'L_Tip', anchor: 'tip',
    title: 'Силиконовый амбушюр', body: 'Плотно прилегает к уху и уменьшает проникновение внешнего шума.' },
  { start: .313, stop: .328, offset: -1.13, node: 'L_Nozzle', anchor: 'nozzle',
    title: 'Звуковод и сетка', body: 'Звуковод направляет звук в ухо, а сетка защищает канал от пыли.' },
  { start: .334, stop: .349, offset: -.79, node: 'L_Woofer', anchor: 'woofer',
    title: 'Басовый динамик · 11 мм', body: 'Мембрана динамика отвечает за низкие частоты.' },
  { start: .355, moveFrom: .345, stop: .365, offset: -.54, node: 'L_Tweeter', anchor: 'tweeter',
    title: 'Твитер · 6 мм', body: 'Отдельный динамик воспроизводит высокие частоты.' },
  { start: .376, stop: .392, offset: .19, node: 'L_Body', anchor: 'shell',
    title: 'Корпус вкладыша', body: 'В корпусе крепятся динамики. На ножке расположена сенсорная зона управления.' },
] as const;

export const chapters = [
  { start: 0, stop: 0, art: 'coast', title: 'Камни и волна', body: 'Кейс Buds Pro 2 на берегу. Волна переносит его в студию.' },
  { start: coastEnd, stop: .20, art: 'case', title: 'Кейс открывается', body: 'Smart Dial, шарнир и два вкладыша, выходящие из диагональных гнёзд.' },
  { start: .27, stop: .345, art: 'drivers', title: 'Разбор вкладыша', body: 'Условная схема двухдрайверного вкладыша.' },
  { start: phoneReveal, stop: .515, art: 'phone', title: 'Nothing Phone (3)', body: 'AMOLED 6,67″, три задние камеры по 50 Мп и Glyph Matrix.' },
  { start: .815, stop: .843, art: 'board', title: 'Камера внутри часов', body: 'Контроллер, чипы и память Watch Pro. Условная визуализация.' },
  { start: watchReveal, stop: .955, art: 'watch', title: 'Циферблат и финал', body: 'Часы Watch Pro с AMOLED 1,96″. Активность и пульс показаны на демонстрационных данных.' },
] as const;

export const beats = [
  { start: 0, title: 'С берега\nв студию', body: 'Прокрутите, чтобы открыть кейс Buds Pro 2 и рассмотреть Phone (3) и Watch Pro.' },
  { start: .043, title: '', body: '' },
  { start: .13, title: 'Buds Pro 2', body: 'Два динамика. Один Smart Dial.' },
  { start: .157, title: 'Smart Dial', body: 'Настройте управление в Nothing X.', anchor: 'dial' },
  { start: .183, title: '', body: '' },
  ...budParts,
  { start: budsExplodeEnd, title: '', body: '' },
  { start: .489, title: 'Nothing Phone (3)', body: '' },
  { start: .632, title: 'AMOLED 6,67″', body: 'Частота обновления до 120 Гц.' },
  { start: .662, title: '', body: '' },
  { start: .684, title: 'Основная камера', body: '50 Мп', anchor: 'camera-main' },
  { start: .698, title: 'Сверхширокоугольная', body: '50 Мп', anchor: 'camera-wide' },
  { start: .709, title: 'Перископическая', body: '50 Мп', anchor: 'camera-tele' },
  { start: .717, title: 'Glyph Matrix', body: '489 светодиодов.', anchor: 'glyph' },
  { start: .76, title: '', body: '' },
  { start: .824, title: 'Внутри Watch Pro', body: 'Условная визуализация.' },
  { start: .856, title: 'Контроллер', body: 'Условная визуализация.' },
  { start: .877, title: 'Чипы и память', body: 'Условная визуализация.' },
  { start: .897, title: '', body: '' },
  { start: .922, title: 'AMOLED 1,96″', body: '410 × 502 пикселей.' },
  { start: .941, title: 'Watch Pro', body: 'Алюминиевая рамка и оранжевый ремешок.' },
  { start: .957, title: 'Активность', body: 'Демонстрационные данные.' },
  { start: .972, title: 'Пульс', body: 'Демонстрационные данные.' },
  { start: collectionReveal, title: 'Устройства\nв коллекции', body: '' },
] as const;

export function steppedIndex(steps: readonly { start: number }[], progress: number) {
  for (let index = steps.length - 1; index >= 0; index--) {
    if (progress >= steps[index].start) return index;
  }
  return 0;
}
