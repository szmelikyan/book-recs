---
description: Фанфики — fanfic scan [фандом], fanfic settings
argument-hint: scan [фандом] | settings
---

Читатель написал: `fanfic $ARGUMENTS`. Прочитай `modes/fanfic.md` и сделай по нему:

- `scan` без фандома — `node fanfic.mjs scan`: все фандомы и авторы читателя;
- `scan <фандом>` — `node fanfic.mjs scan "<фандом>"`: только этот фандом (его название, часть названия или другое имя из `aliases`);
- `settings` — покажи читателю его настройки фанфиков по-русски и спроси, что поменять.

Сначала `node fanfic.mjs settings`: если `onboarded: false` или есть `missing_required` — сначала первая настройка. Долгий скан (глубина `all`) запускай в фоне и предупреди читателя.
