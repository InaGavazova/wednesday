# Translating

The English text is the key, so a translation is one JSON file.

1. Copy `public/locales/_template.json` to `public/locales/<code>.json`. The code is a language code such as `bg`, `de` or `pt-br`.
2. Write the name of the language in `"@language"`, in that language.
3. Fill in the texts. An empty text stays English, so you can do it in parts.
4. Run `npm run i18n`. It says how many texts are done and points out mistakes.
5. Choose the language in Admin > Branding.

Rules:

- Keep the parts in braces: `"{n} items"` needs `{n}` in the translation as well.
- Do not add `<`, `>` or `"` if the English text has none.
- Languages with more than two plural forms add keys with the form's name: `"{n} items|few": "..."`. The names are those of [Intl.PluralRules](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl/PluralRules).

The names of the starting boards, columns and statuses are data, not interface texts. You can rename boards, groups and labels in the app. Some columns are found by their title, see [ARCHITECTURE.md](ARCHITECTURE.md#names-the-code-relies-on).

After changing texts in the code, run `npm run i18n` to refresh the template.
