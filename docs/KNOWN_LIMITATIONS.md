# Known dependency limitations

The most recent server npm audit after the Multer and Nodemailer updates reported **18
advisories: 14 moderate, 2 high, and 2 critical**. These are reports about vulnerable
package versions in the dependency tree; they do not prove that the application is
exploitable. The affected versions and audit totals can change when dependencies change, so
run `npm audit` for a current report.

The requested server updates are in place: Multer is `2.5.0`, Nodemailer is `10.6.7`, and
the compatible `cross-spawn` patch is `7.1.2`. The Dialogflow package was not among the
packages reported by that audit. No `--force` upgrade was used.

## High and critical findings left for a separate toolchain update

- **Vite 5.4.21 — high, development/test dependency.** npm's suggested fix requires
  Vitest 5, a major change to the test toolchain.
- **Zod 3.25.76 — high, runtime dependency.** The suggested fix is Zod 4. That major
  upgrade could change request validation behavior and needs its own compatibility work.
- **Tinypool 1.1.1 — critical, development/test dependency.** npm's compatible fix path
  requires Vitest 5, a major test-runner update.
- **Vitest 2.1.9 — critical, development/test dependency.** The suggested fix is Vitest 5,
  which is a major test-runner update.

## Moderate findings left for compatible major updates

- **`@typescript-eslint` plugin, parser, type-utils, typescript-estree, and utils 7.18.0**
  — development dependencies. The suggested fixes require TypeScript-ESLint 8 and
  compatibility checks for the project's lint rules.
- **`@vitest/mocker` 2.1.9, `vite-node` 2.1.9, and `esbuild` 0.21.5** — development/test
  dependencies. Their suggested fix path is tied to the Vitest 5 upgrade.
- **ESLint 8.57.1, `file-entry-cache` 6.0.1, `flat-cache` 3.2.0, `rimraf` 3.0.2, and
  `glob` 7.2.3** — development dependencies. npm's proposed ESLint 10 fix is a major
  upgrade and needs configuration/plugin compatibility work.
- **`minimatch` 9.0.9** — development dependency. Its suggested fix is tied to the
  TypeScript-ESLint 8 upgrade.

These remaining updates were not included in the requested Multer/Nodemailer work. They
were left unchanged rather than using breaking upgrades that could disrupt validation or
the test toolchain.
