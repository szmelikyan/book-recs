# Импорт данных читателя

Данные читателя лежат в `data/reader/` и не покидают этот компьютер.

| Источник | Как получить | Команда |
|---|---|---|
| Goodreads | My Books → Import and export → Export Library → скачать CSV | `node import.mjs goodreads <файл.csv>` |
| Свой канал с отзывами в Telegram | Telegram Desktop → канал → ⋮ → Export chat history → формат JSON | `node import.mjs telegram <result.json>` |
| ФантЛаб | логин или ссылка на профиль | `node fantlab.mjs user <логин>` |
| Яндекс Книги | API и экспорта нет — список или скриншоты полок | прочитай и запиши в `data/reader/notes.md` |

Подключать можно **только свой** канал.

После импорта:
1. `node import.mjs profile` — сводка.
2. Для канала: прочитай `data/reader/channel.json` и выпиши в `data/reader/notes.md` книги из отзывов, оценку (если есть) и что понравилось / не понравилось — коротко, по одной строке на книгу.
3. Расскажи читателю, что теперь известно: сколько книг, любимое, нелюбимое — 3–4 строки.
