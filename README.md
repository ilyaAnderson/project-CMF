# CMF Store — интерактивная витрина

Адаптивный учебный концепт витрины устройств CMF by Nothing, с интерактивным 3D-обзором на React, TypeScript и Three.js.

**Демо:** https://ilyaanderson.github.io/project-CMF/

## Возможности

- Адаптивная промо-карусель с кнопками, свайпом и паузой при фокусе или наведении.
- Шесть глав с прокруткой вперёд и назад. Берег воспроизводится по отрендеренным в Blender кадрам, кадр зависит от прокрутки. Интерактивные модели подгружаются по мере просмотра. Режим «Кадры» доступен при уменьшенном движении и при отсутствии WebGL.
- Каталог устройств с переключением цветовых вариантов.
- Карточки товара с подробностями и ценой.
- Корзина: добавление товаров, изменение количества, подсчёт суммы и сохранение в `localStorage`.
- Диалоги, уведомления и управление с клавиатуры.
- Поддержка системной настройки уменьшения анимации.

Корзина демонстрационная: заказ и платёж не отправляются.

## Запуск

В корне проекта запустите статический сервер.

```bash
python3 -m http.server 8000
```

Откройте http://localhost:8000 и выберите «3D-обзор».

### Работа с обзором

Исходники интерфейса находятся в `src/store`, таймлайн и рендерер в `src/showcase`. Редактируемые сцены Blender находятся в `models/`, веб-экспорты в `material/cmf/models/`. Внутренности часов и вкладыша показаны схематично.

После изменения TypeScript пересоберите модули для статического сайта.

```bash
npm ci
npm run typecheck
npm run build
```

---

# CMF Store — interactive storefront

A responsive storefront concept for CMF by Nothing devices, with a six-chapter scroll-driven React, TypeScript and Three.js product tour. Editable Blender scenes are in `models/`.

**Live demo:** https://ilyaanderson.github.io/project-CMF/

It includes an accessible campaign carousel, product color variants, detail dialogs, and a browser-persisted demo cart with quantity controls. Checkout and payment are not connected.

Run `python3 -m http.server 8000` from the project root and open http://localhost:8000.
