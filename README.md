# book-recs — прототип

ИИ-сервис рекомендаций книг. Диалог ведёт Claude Code (агент читает `CLAUDE.md`), детерминированную работу делают Node-скрипты без зависимостей.

## Запуск

```
cd ~/book-recs
claude
```

и пишите агенту: «посоветуй что-нибудь…», «вот список переводов…», «загрузи мой Goodreads».

Другой человек на этом же компьютере запускает агента со своим профилем — его импорты и заметки лягут в отдельную папку `data/readers/<имя>/`, база переводов общая:

```
BOOK_RECS_READER=Аня claude
```

Необязательные настройки — скопируйте `config/config.example.json` в `config/config.json`:
- `default_mode` — `ru` или `ru+en`;
- `contact` — e-mail в User-Agent: Open Library тогда разрешает 3 запроса в секунду вместо 1;
- `google_books_key` — бесплатный ключ Google Books API (без него квота быстро кончается).

## Что где

| Файл | Назначение |
|---|---|
| `lib/rules.mjs` | режимы RU / RU+EN и правило «вероятно урезано» — источник истины |
| `db.mjs`, `lib/store.mjs` | база переводов `data/books.json` |
| `intake.mjs` | пакетная запись переводов списком |
| `fantlab.mjs`, `openlibrary.mjs`, `googlebooks.mjs`, `ao3.mjs` | внешние источники |
| `import.mjs` | данные читателя (Goodreads, свой Telegram-канал) → `data/reader/` |
| `modes/*.md` | сценарии агента: подбор, приём переводов, импорт |

## Тесты

```
npm test
```
