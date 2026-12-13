# Ассеты фронтенда

Изображения созданы встроенным ImageGen по выбранному [макету](reference.png) для первого этапа интерфейса. Это оригинальные демонстрационные иллюстрации, а не обложки настоящих игр. Исходные PNG сохранены в проекте; текст, кнопки, карты и навигация реализованы компонентами.

## Файлы

| Файл относительно корня проекта | Назначение |
|---|---|
| `frontend/public/assets/crystal-garden.png` | Обложка основной демонстрационной игры |
| `frontend/public/assets/cat-adventure.png` | Обложка приключения и личной колоды |
| `frontend/public/assets/magic-stage.png` | Растровая магическая сцена позади интерактивных карт |
| `frontend/public/assets/card-back.png` | Рубашка новых карт |

## Официальные логотипы (отдельно от AI-иллюстраций)

- Значок вкладки `frontend/public/favicon.ico` — копия исходного `brand/games-icon.ico`, полученного с `https://yandex.ru/games/favicon.ico`. Это официальный многоразмерный ICO с жёлтым игровым контроллером; он подключён в metadata Next.js как icon и shortcut.

- `frontend/public/brand/yandex-games.png` — неизменённый официальный PNG из [файлов Яндекс Игр](https://yandex.ru/support/games/ru/logo), источник: `https://yastatic.net/s3/doc-binary/src/support/games/ru/files/logo-ru-full.png`.
- `frontend/public/brand/yandex-wordmark.png` — растровое представление официального [PDF логотипа Яндекса](https://company-docs.s3.yandex.net/logo21/yandex_logo_ru.pdf); удалены только пустые прозрачные поля. Цвета и пропорции знака не изменены.
- В текущем интерфейсе используются `yandex-symbol.png` и `games-symbol.png`: исходные пиксели отдельных знаков из официального [короткого логотипа](https://yastatic.net/s3/doc-binary/src/support/games/ru/files/logo-ru-short.png), сохранённого как `games-short.png`. Удалены соседние элементы и прозрачные поля; рисунок, цвета и пропорции знаков сохранены. Знаки расположены рядом вверху левой панели, отдельными ссылками на `ya.ru` и `yandex.ru/games`. Белые плашки и прежний проектный значок убраны.
- `ui-chrome-reference.png` — дополнительный пользовательский референс для расположения логотипов, навигации и заголовка. Основная сцена с двумя колодами следует `reference.png` и ранее согласованной механике.

## Промпты генерации растровых иллюстраций

Обновлённый MVP-набор аватаров содержит четыре локальных изображения в `frontend/public/assets/avatars/`. `astronaut.svg` и `rover.svg` — оригинальные векторные иллюстрации проекта с градиентами; `alien.png` и `robot.png` — 3D-иконки [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji), MIT. Исходный commit, пути файлов и текст лицензии сохранены рядом в `SOURCE.json` и `LICENSE.txt`. Набор следует пользовательскому референсу по механике выбора персонажа и пастельного фона; изображения не заявляются официальными аватарами Яндекса. Браузер загружает их локально, без внешнего CDN.

Типографика интерфейса опирается на [документированную систему Gravity UI](https://gravity-ui.com/design/branding/typography): локальный Inter, согласованные размеры, интервалы и начертания. Иконки — `@gravity-ui/icons`, круглые аватары — компонент [Avatar](https://gravity-ui.com/components/uikit/avatar). Игровые варианты аватара используют существующие оригинальные иллюстрации кота и кристалла через оптимизацию Next Image; новые сторонние фотографии не добавлены. Это стилистика проекта хакатона, без заявления о точном воспроизведении фирменного шрифта сервисов Яндекса.

Каждый вызов получил `reference.png` как визуальный референс; `transparent_background=false`. Использован встроенный инструмент, не CLI/API с ключом пользователя.

### crystal-garden.png

> Generate ONE production game-cover raster asset ONLY, 1200 x 900 landscape. Reference is a UI mockup; extract its visual art direction, not any UI. Subject: beautiful enchanted crystal garden with a giant glowing faceted purple-yellow crystal, pink flowering trees, blue-green stream, ancient stone arch, vivid stylized polished 3D illustration. Match the main game artwork in reference. Camera immersive close landscape with focal crystal center-left, beautiful lush colors, premium casual browser-game cover. Image must fill entire canvas. NO cards, frame, text, letters, logos, buttons, background UI, screenshots, borders or any interface. Only the original fantasy landscape illustration.

### cat-adventure.png

> Generate ONE production game-cover raster asset ONLY, 1200x900 landscape. Match the top saved cat-game artwork in attached UI reference, but ONLY draw the illustration full canvas, no interface. A charming friendly ginger cat with small leather adventurer backpack, happy round eyes, standing on sunny meadow stepping stones overlooking a magical green valley, distant fairy-tale castle, blue sky and fluffy clouds. Vibrant polished stylized 3D casual browser-game cover, adorable and high-quality, beautifully lit, consistent art style with lush crystal-garden illustration in the reference. Cat is primary focal subject center, well framed with space for cropping. NO card frame, UI, text, letters, logos, borders, buttons or screen.

### magic-stage.png

> Production raster web UI scene background asset, 1600 x 1000 landscape. Attached reference contains cards and UI; output ONLY the original magical atmosphere and empty stage with NO cards and NO UI. Matte very dark ink purple background #100d20, perfectly plain dark edges on all four sides to blend with web page. At horizontal center x=800, y=760 a brilliant thin elliptical magical portal ring, warm glowing golden-yellow perimeter mixed with violet and magenta light, about 850px wide and 140px high, floating above a barely visible dark stage. Elegant golden and purple light ribbons rise from the ring in a helix around an EMPTY CENTRAL VERTICAL AREA where HTML game card will be placed. Keep the center mostly empty, ribbon can pass behind it. A delicate golden arc from x900 y350 toward x1320 y570 suggests a magical card flying into saved deck on the right, no arrowhead. Fine tiny gold and violet motes sparkle around ring and helix, premium cinematic magical collectible-card atmosphere matching reference. No thick solid pedestals, no round button, no frame, no cards, no game cover, no text or letters, no logos, no symbols, no UI, no neon instructional diagram. Dark empty generous space above ring. This image will be rendered as an actual background behind separate interactive HTML cards.

### card-back.png

> Generate ONE flat rectangular card-back texture asset 600 x 900 portrait. Reference image has a face-down purple card deck at lower left; match its purple-and-gold design. Output a single card BACK, perfectly straight front-on orthographic, full canvas edge-to-edge surface, no perspective. Rich violet enamel with subtly illuminated lighter purple center, tasteful thin rounded golden border inset 35 pixels from edge, original simple small four-point warm golden magical glint in exact center. Smooth beautiful high-quality collectible-card back, refined warm yellow and purple, slight tactile enamel material. No characters, text, letters, logos, UI, buttons, card stack, dimensional edge, external shadow, floor or scene background. Pure one texture to apply to an HTML card surface.
