# Contributing

Bug reports, translations and code are welcome.

- **A bug**: say what you did, what you expected and what happened. Leave out real client names and passwords.
- **A bigger feature**: open an issue first, so nobody works for nothing.
- **A translation**: see [docs/TRANSLATING.md](docs/TRANSLATING.md).
- **A security problem**: do not open an issue, see [SECURITY.md](SECURITY.md).

Before you send code:

1. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
2. Put every text people see in `_('...')` and run `npm run i18n`.
3. Add or adjust a test in `tests/`. Use made-up people and `@test.local` or `@example.com` addresses.
4. Run `npm test`.

The app has three runtime packages on purpose. Please discuss a new one first.
