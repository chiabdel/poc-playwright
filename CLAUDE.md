# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

E2E tests for the DateBook web app (PHP), written as French Gherkin scenarios and run by Playwright through `playwright-bdd`. Plain CommonJS JavaScript (no TypeScript, no build step). `README.md` (in French) is the team's full guide: step catalogue, conventions, pre-push checklist, common errors. Read it before adding a scenario or step, and keep it up to date when a common step or convention changes.

## Commands

```
npm install && npx playwright install firefox
cp .env.example .env              # DATEBOOK_URL, DATEBOOK_USER, DATEBOOK_PASSWORD
npm run bddgen                    # generate specs from .feature files; reports missing/ambiguous steps
npm test                          # bddgen + playwright test
npm run test:headed               # headed browser
npx playwright test -g "Création d'un contrat"     # one scenario (run bddgen first)
npx playwright test tests/features/contrat         # one feature (run bddgen first)
npx playwright test --grep "@jira:PROJ-123"        # scenarios linked to a Jira test
npm run report                    # HTML report (trace + screenshots always on)
npm run extract:structure         # crawl the app's structure into structure-output/
bash infra/poc-up.sh              # POC chain: start + provision mock app, GitLab, runner (idempotent, re-pushes the working tree)
bash infra/poc-run-pipeline.sh    # trigger the manual E2E pipeline and wait for its result
```

Raw `npx playwright test` runs the specs already in `.features-gen/`. Run `npm run bddgen` after any change to a `.feature` or steps file, or use `npm test`. There is no linter or unit-test suite. `npm run bddgen` is the fast check that steps resolve.

## Architecture

- `playwright.config.js`: `defineBddConfig` collects `tests/features/**/*.feature` plus steps from `tests/common/fixtures.js`, `tests/common/steps/*.js` and `tests/features/**/steps/*.js`, and generates specs into `.features-gen/` (gitignored). Steps placed anywhere else are not found. There is one project, Firefox at 1920x1080. Tests are fully parallel and run headless only when `CI` is set.
- `tests/common/fixtures.js` is the single entry point for steps. It extends the `playwright-bdd` `test` with every page object as a fixture, plus:
  - `scenarioData`: a fresh object for each scenario, used to share values between steps. Never use module-level `let` variables, because scenarios run in parallel.
  - `jiraAnnotations` (auto fixture): turns each `@jira:KEY` Gherkin tag into a Playwright `jira` annotation.
  
  Steps must import `Given/When/Then` from this file, never from `playwright-bdd` directly. A new page object has to be registered here before a step can destructure it.
- `tests/common/pages/BasePage.js` holds the generic actions and assertions: menus, forms by label, tables, breadcrumb, pagination, success alert. Menus and submenus are maps in `this.menus` / `this.sousMenus`, from the exact Gherkin label to its `data-test` selector. A scenario that uses a new menu needs a new entry there. Feature page objects extend `BasePage`.
- `tests/common/steps/common.steps.js` holds the generic steps, which cover most scenarios. `fillForm` resolves the date tokens `${today}` and `${todayPlusOneYear}` (see `utils/dates.js`). The step `le message de succès est affiché` substitutes `{Champ}` with the value stored in `scenarioData` by `je renseigne les informations :`.
- `tests/features/<feature>/` contains `<name>.feature`, `pages/` and `steps/`. Dependency rule: features may use `common`, but `common` never depends on a feature (the only exception is the fixture registration in `fixtures.js`), and features never depend on each other.
- `tests/common/utils/env.js` reads the env vars lazily and throws a clear error when one is missing.
- `tools/extract-structure.js` is a GDPR-safe crawler. It logs in, follows only GET links (never logout/delete links), and records menus, headings, buttons, columns and field labels, never row data or field values. It writes `structure-output/app-structure.{json,md}` (gitignored). Use its output to find the `data-test` selectors and screen labels to use in new tests.

- POC chain (README section 12), all in `docker-compose.yml` on network `poc-net`:
  - `datebook-mock/` is an Express mock of the DateBook screens the tests cover. Its labels, ids, `data-test` attributes and CSS classes mirror the selectors in `BasePage`/`LoginPage`. A test on a new screen needs that screen added here.
  - `infra/gitlab/` is a GitLab CE image with a low-memory config, served at `localhost:8929`.
  - `gitlab-runner` is a separate container using the docker executor: each job runs in its own `mcr.microsoft.com/playwright` container on `poc-net`.
  - `infra/provision/` creates the project, the masked `DATEBOOK_PASSWORD` variable and the runner, and pushes the working tree.
  - `.gitlab-ci.yml` runs only on `web`/`api` sources (manual). Keep its Playwright image tag equal to the `@playwright/test` version.

## Conventions (from README)

- Start every `.feature` with `# language: fr`. Use the keywords `Étant donné que` / `Quand` / `Alors` / `Et`. Labels in the Gherkin must match the screen exactly (case, accents, apostrophes).
- No selectors or technical details in `.feature` files. No locators in steps: a step makes a single call into a page object.
- Locator preference: `getByRole` → `getByLabel` → `getByPlaceholder`/`getByText` → `data-test` → CSS as a last resort.
- No `waitForTimeout`; rely on `expect` auto-waiting. Leave no debug `console.log`, `test.only` or `.skip`.
- Each scenario is independent: it starts with `je suis authentifié` and creates its own data. Do not depend on a specific existing record.
- Each scenario carries a `@jira:KEY` tag. `PROJ-TODO` is a placeholder that must be replaced before pushing.
- Prefer adding reusable behaviour to `BasePage` or to the common steps over duplicating it in a feature. Before writing a new step, rephrase the scenario to use the existing steps if possible.
- A new scenario must pass 3 runs in a row before it is pushed.
