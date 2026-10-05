# Translations

Translations live in this folder, one JSON file per language. `en.json` is the source of truth: every key used in the
app must exist there, and the other files translate it.

## How to translate

1. Open the file for your language, for example `de-DE.json`.
2. Translate the values. Keep the keys and any `{placeholders}` unchanged.
3. Commit and open a pull request.

## How to add a new language to the dropdown

1. Create `src/lang/<language-code>.json`, for example `zh-TW.json`.
2. Add the language at the end of `languageList` in `src/i18n.js`, format: `"zh-TW": "繁體中文 (台灣)",`.
3. Commit and open a pull request.
