<div align="center">
  <a href="https://tury.dev"><img src="https://tury.dev/logo.svg" alt="Turystack" width="88" height="88" /></a>
  <h1>@turystack/react-reviewer</h1>
  <p>A review bar for the Vite and Next.js dev servers: mark any part of a screen and leave a comment for an agent to resolve.</p>
  <p>
    <a href="https://www.npmjs.com/package/@turystack/react-reviewer"><img src="https://img.shields.io/npm/v/@turystack/react-reviewer" alt="npm version" /></a>
    <a href="https://github.com/turystack/react-reviewer/actions/workflows/typecheck.yml"><img src="https://github.com/turystack/react-reviewer/actions/workflows/typecheck.yml/badge.svg?branch=main" alt="Typecheck and Lint" /></a>
    <a href="https://github.com/turystack/react-reviewer/actions/workflows/tests.yml"><img src="https://github.com/turystack/react-reviewer/actions/workflows/tests.yml/badge.svg?branch=main" alt="Tests" /></a>
    <a href="https://github.com/turystack/react-reviewer/actions/workflows/build.yml"><img src="https://github.com/turystack/react-reviewer/actions/workflows/build.yml/badge.svg?branch=main" alt="Build" /></a>
    <a href="https://github.com/turystack/react-reviewer/actions/workflows/tests.yml"><img src="https://img.shields.io/badge/coverage-%E2%89%A585%25%20per%20file-brightgreen" alt="Coverage of at least 85% in every file" /></a>
    <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript" /></a>
    <a href="https://github.com/turystack/react-reviewer/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  </p>
  <p>
    <a href="https://tury.dev/libs/react-reviewer">Documentation</a> ·
    <a href="https://www.npmjs.com/package/@turystack/react-reviewer">npm</a> ·
    <a href="https://github.com/turystack/react-reviewer/issues">Issues</a>
  </p>
</div>

## What it solves

A floating bar for the Vite and Next.js dev servers: mark any part of a screen with a comment, and each mark becomes a JSON record with its screenshots, for an agent to read and resolve. It also shows the [test cases](#test-cases) of the open screen, for a person to answer before the tests are written.

- **Marks with context:** each one keeps its place on the screen and its screenshots.
- **Plain files:** every mark is a JSON record in `.review/`, shared through git.
- **Development only:** a production build never sees it.
- **Test cases on the screen**, for a person to answer before the tests are written.

## Installation

```bash
pnpm add -D @turystack/react-reviewer
```

One line in the app's `vite.config.ts`, and nothing in the app's code:

```ts
import { reactReviewer } from '@turystack/react-reviewer/vite'

export default defineConfig({
  plugins: [react(), reactReviewer()],
})
```

### Next.js

Wrap what `next.config` exports, and draw the script in the root layout, inside `<body>`:

```js
// next.config.mjs
import { withReactReviewer } from '@turystack/react-reviewer/next'

export default withReactReviewer({ reactStrictMode: true })
```

```tsx
// app/layout.tsx
const reviewer =
  process.env.NODE_ENV === 'development' && process.env.REACT_REVIEWER_SCRIPT

{reviewer ? <script {...JSON.parse(reviewer)} /> : null}
```

`withReactReviewer(config, options)` takes the same [options](#options), and a config that is a function too. It only acts on `next dev`: the routes run on a server of their own, on this computer alone, and Next sends `/@react-reviewer` to it.

- With a `proxy.ts` that asks for a login, let `/@react-reviewer/` through in development. Behind the login, the bar only works for who is in.
- The bar reads the folder again when the window gets the focus back, not at each change.
- Components that ran on the server are in the record, but the bar cannot offer "everywhere this component is used" for them.

### Apps inside a page

A page that shows apps in an `iframe`, such as a design workbench, can allow the bar of the app on view:

```tsx
<iframe
  data-react-reviewer-frame={JSON.stringify({
    scenarios: { listOrders: 'empty' },
    session: 'mocked',
  })}
  src="http://shop.localhost:5173"
/>
```

Give the attribute only to the frame on view. Both need the bar, and one shows at a time: **App | Design page** changes which. A mark goes to the app it was made in, and `design` says how the page had it. Any other `iframe` stays without a bar.

## Remove

Delete those lines. Nothing else in the project knows about the bar.

The records live in `.review/`, at the workspace root. Commit it: that is how the marks reach the other people and the agents, and [merging them](#working-together) is simple. To keep them on one computer, add `.review/` to your `.gitignore`.

Leave `.review/` out of your formatter and linter. The bar has its own order and line breaks, and puts them back.

### Peer dependencies

The app already provides it: `vite` 8 or later, only for the Vite plugin.

## Options

All of them are optional.

| Option | Default | What it does |
|---|---|---|
| `app` | the name of the app's folder | The app's name in the records |
| `directory` | `.review` at the workspace root | Where the records go. Apps of one workspace share it |
| `cases` | `cases` in the folder of the records | Where the [test cases](#test-cases) are, a file per feature |
| `position` | `'bottom'` | Where the bar starts: `bottom`, `bottom-right`, `bottom-left`, `top-right` or `top-left`. Whoever moves it keeps their own choice, in their browser |

## Only in development

The plugin applies to `serve` alone, and in Next.js to `next dev`: a production build never sees it. On the dev server, the bar is a low-priority `async` script that waits for the browser to be idle, so the app paints first. The code that takes screenshots only loads with the first one.

To turn it off without removing it:

- `REACT_REVIEWER=off` in the environment or in the app's `.env`: no script, no route.
- `?reviewer=off` in the address: gone from this browser until someone opens with `?reviewer=on`.
- Inside an `iframe` [nobody allowed](#apps-inside-a-page) and in an automated browser it does not show. `?reviewer=on` turns it on for the tab.

## Use

1. Press **Review**, or `Alt+R` (`⌥R` on a Mac). The shortcut closes nothing: open the dialog, the menu or the tooltip first, then press it.
2. Click an element, drag an area, or press `P` for the whole page. By keyboard, `Tab` goes through the elements, the arrows go up and down the structure, `Enter` marks and `Esc` leaves.
3. Write the comment and choose how far it reaches: only here, or everywhere that component is used. `Enter` saves, `Shift+Enter` breaks the line.
4. **Note** is for what applies to the whole product. It has no place on the screen and no screenshot.
5. **List** has every mark, by screen, starting with the one that is open. **Done** closes the round, and the next mark opens another.
6. When a mark is resolved, **Check** shows before and after, to approve or reopen.

Each mark, reply and answer says who made it, by the name in git (`git config user.name`). An e-mail is never read or saved. Without git, it is "Someone".

In a project with [test cases](#test-cases), the bar also has their button, with how many wait for an answer on this screen.

### The list

- Press a card to go to its place. The list stays open, on the side that leaves the place in sight, and the card stays outlined. On a phone, where it covers the screen, it closes.
- The arrow of a card shows the conversation and what was done. A card where the agent asked something opens by itself.
- Search by number, by words or by who made it, and filter by open, to check and approved. `↑` and `↓` go from card to card.
- A press on the page closes the list or the test cases, and the page gets that press too. So does `Esc`. What was being written is there when they open again.
- A mark of the whole page has no number on the page: it is only in the list.
- A file with an error or a merge conflict is named at the top, and the others go on working.

### The bar

The button with the small screen moves the bar to one of five positions. The arrow folds it, and the numbers on the page go with it. If the bar would cover a button of an open dialog, it moves to another position until the dialog closes.

## What is saved

A file for each mark, so two people who mark at the same time never write to the same one:

```
.review/
  2026-12-22-round-1-k3f9/
    round.json
    20261222-140211-a07c.json          a mark
    20261222-140211-a07c-screen.webp   the screen, with the mark outlined
    20261222-140211-a07c-crop.webp     only the marked part
    20261222-140211-a07c-after.webp    added by whoever resolves it
  cases/
    orders.json                        the test cases of a feature
```

The letters at the end of a round and of a mark are only there so that no two are the same. Screenshots are WebP, up to 1728 px wide: about 50 KB a screen. A browser that cannot write WebP, such as Safari, saves PNG.

A mark:

```json
{
  "id": "20261222-140211-a07c",
  "number": 1,
  "status": "open",
  "scope": {
    "type": "component",
    "component": "StatusBadge",
    "matches_on_page": 10
  },
  "comment": "Use the same green as the other badges",
  "app": "shop",
  "url": "http://shop.localhost:5173/orders",
  "page_title": "Orders",
  "created_by": "Ana Lopes",
  "created_at": "2026-12-22T14:02:11.000Z",
  "components": [
    "StatusBadge",
    "OrderTable"
  ],
  "component_files": {
    "StatusBadge": "apps/shop/src/status-badge.tsx"
  },
  "screenshots": {
    "crop": "20261222-140211-a07c-crop.webp",
    "screen": "20261222-140211-a07c-screen.webp"
  },
  "messages": [],
  "resolution": null,
  "previous_resolutions": []
}
```

| Field | What it says |
|---|---|
| `id` | The name of its file. What tells two marks apart, and never changes |
| `number` | For people to talk about it. It [may change](#working-together) once, after a merge |
| `status` | `open`, `resolved`, `approved` or `reopened` |
| `scope` | `here`, `component` (everywhere it is used) or `general` (the whole product) |
| `comment` | The request |
| `created_by`, `created_at` | Who made it, and when |
| `url`, `page_title`, `scroll`, `screen` | Where the screen was, and how: size, theme and language |
| `mark` | Mode (`element`, `area` or `page`) and position. `null` in a general note |
| `element` | Role, name, nearby texts, selector, and the dialog it was in |
| `components`, `component_files` | The components from smallest to largest, and the file of each |
| `design` | Only in a mark made [inside another page](#apps-inside-a-page): its `url`, and the `scenarios` and `session` the app had |
| `screenshots` | File names. `null` when there is none |
| `messages` | The conversation: `{ author: 'owner' \| 'agent', created_by, created_at, text }` |
| `resolution` | What was done. `null` while open |
| `previous_resolutions` | Earlier attempts, when it was reopened |

`round.json` has `round`, `started_by`, `started_at`, `finished_at` (`null` until **Done**), `last_number` (the highest number deleted from it, when there is one) and `version`. A round belongs to who started it, and **Done** closes only yours.

To validate them, use the schemas the bar uses. Extra keys are kept:

```ts
import { MarkSchema, RoundSchema } from '@turystack/react-reviewer/record'

const round = RoundSchema.parse(JSON.parse(roundText))
const mark = MarkSchema.parse(JSON.parse(markText))
```

### Records of earlier versions

Earlier versions kept the marks of a round in one `review.json`. Those rounds still open, and can be checked, approved, reopened and closed where they are. Read file names from the record, never build them: they had others (`-rodada-1`, `-tela.png`, `-recorte.png`, `-depois.png`). The next mark goes to a round of files, and the numbering goes on from them.

To turn them into files, stop the dev servers and run, at the workspace root:

```bash
pnpm react-reviewer convert --dry-run
pnpm react-reviewer convert
```

It writes the new folder next to the old one, with the screenshots in WebP, compares the two mark by mark, and only then swaps them. The old folder stays as `.review-old-…`, ignored by git, for you to delete. `--author "Ana Lopes"` says who made those marks, which was not written down; without it, it is your name in git. It takes [`cwebp`](https://developers.google.com/speed/webp/docs/cwebp).

### Screenshots of an approved round

Once every mark of a round was approved, its screenshots may no longer be worth their space. This deletes them and keeps the records, when you decide:

```bash
pnpm react-reviewer drop-screenshots .review/2026-12-22-round-1-k3f9 --dry-run
pnpm react-reviewer drop-screenshots .review/2026-12-22-round-1-k3f9
```

It refuses a round that is still open, or with a mark not approved yet.

## How an agent reads and resolves

1. Read the marks of the rounds whose `round.json` has `finished_at` filled in: every other `.json` in the folder is one. Work on the ones that are `open` or `reopened`. In a round without `finished_at`, someone is still marking.
2. Start with the ones whose `scope.type` is `general`: one of them may resolve several others. In a `reopened` mark, what is missing is in the last of `messages`.
3. Look at the screenshots. `component_files` and `components` lead to the code. When `scope.type` is `component`, change the component, not only that screen.
4. Save a screenshot of **each** screen you touched in the round's folder, as `<id>-after.webp`, `<id>-after-2.webp` and so on, up to 1728 px wide: `cwebp -q 80 -resize 1728 0 shot.png -o <id>-after.webp`. A name takes letters, numbers, `-` and `_`. `.png` and `.jpg` work too, and weigh ten times more.
5. In the file of the mark, change only this:

```json
{
  "status": "resolved",
  "resolution": {
    "summary": "The badge is the same green on Orders and in the order panel.",
    "resolved_at": "2026-12-22T15:10:00Z",
    "screens": [
      {
        "title": "Orders",
        "url": "http://…/orders",
        "screenshot": "20261222-140211-a07c-after.webp"
      }
    ]
  }
}
```

6. Something unclear? Leave the mark open and add `{ "author": "agent", "text": "…" }` to `messages`. The answer comes in the same place.

Someone may be marking while you write. Read the file again right before saving, and never write back an old copy. `approved` is a person's decision. A record with an error shows in the list and is not deleted.

When you talk about a mark, say its number. When you write one down to find it later, use its `id`.

## Working together

Commit `.review/` with the code, and merge as usual. What two people do in different marks, or in different test cases, never conflicts. Git asks for help only when both changed the same mark or the same case, or when one deleted a mark the other changed.

A file in conflict does not stop the bar. It says which one it is, what is in it stays out until it is solved, and everything else goes on.

**Numbers.** Two people may give the same number to their marks before they merge. The oldest keeps it and the others take the next free ones. The bar does it by itself a moment after the merge, once no file is in conflict, and every computer gets to the same numbers. Commit that change.

### How an agent solves a conflict

Open both sides of the file (`git show :2:<path>` is ours, `git show :3:<path>` is theirs) and write one that has it all:

1. **`messages`**: the ones of both sides, each once, by `created_at`. The same goes for `previous_resolutions`, by `resolved_at`.
2. **`status` of a mark**: `reopened` wins over `approved`, because someone still sees a problem. Keep what goes with it: `resolution` is `null`, and the attempt that was refused is in `previous_resolutions`. Between the others, the one that went further: `approved`, `resolved`, `open`.
3. **`resolution`**: when both sides resolved the mark, look at the code after the merge and write what is true in it, with the screenshots of both.
4. **`status` of a test case**: `wrong` wins over `right`, and any answer wins over `pending`. `answered_at` and `last_answer` come from the same side. If `given` or `then` changed, keep the answer with the text it was given to in `last_answer`: the bar asks again by itself.
5. **`comment`, `scope`, `given` or `then` with two texts**: ask the person which one goes. Never choose, and never join the two.
6. **`number`**: either one. The bar settles it.
7. **`round.json`**: the earliest `started_at`, the highest `last_number`, and `finished_at` as `null` if either side has it as `null`.
8. **A mark deleted on one side and changed on the other**: keep it. A mark is only deleted by a person, on the bar.
9. **Two images with the same name**: keep both, one under another name, and name it in the record.

Then check that no `<<<<<<<` is left, that each file is valid by its schema, and that no mark, message or case of either side is missing.

## Test cases

What a screen does, one short sentence per situation, for a person to answer next to the screen itself, before the tests are written. An agent writes them, a person answers on the bar, and the ones answered **Right** become tests.

1. **Test cases** lists the ones of the open screen, by action or part of the screen: the situation, and under it what happens. **Whole project** lists them all, by feature, with how many still wait in each. It is there when other screens have cases.
2. A case with an arrow goes to the screen in that situation: press it. The list comes back with the case outlined. If a dialog or a side panel of the page is open where the list goes, the list moves to the other side.
3. **Right**, or **Wrong** and what is wrong. The answer can change at any time. There is no way to answer them all at once: reading each one is the point.
4. **Add a missing case**, at the end, takes it in the person's own words.
5. **Covered by default** holds the rules every screen follows, such as loading, empty, error and no permission. They are there to be read, ask for no answer and are not counted.

When the text of a case changes after the answer, it asks again on its own and shows what had been answered.

### The file

One file per feature, in `.review/cases/`:

```json
{
  "version": 1,
  "feature": "Orders",
  "app": "shop",
  "cases": [
    {
      "id": "refund-partial",
      "group": "Refund",
      "given": "Part of the order was already refunded",
      "then": "Only what is left can be refunded",
      "path": "/orders/:id",
      "open": "/orders/8?panel=refund",
      "kind": "decision",
      "covers": [
        "ORD-12"
      ]
    },
    {
      "id": "refund-loading",
      "group": "Refund",
      "given": "The order is loading",
      "then": "The panel keeps its size",
      "path": "/orders/:id",
      "kind": "default"
    }
  ]
}
```

| Field | Who writes it | What it says |
|---|---|---|
| `feature` | agent | The name of the feature. Goes for the whole file |
| `app` | agent | The app of the screens, as in the plugin's `app`. Without it, the cases go for any app. Optional |
| `id` | agent | Unique in the file, and stable: it is how an answer finds its case |
| `group` | agent | The action or the part of the screen |
| `given`, `then` | agent | The situation, and what happens. Shown one above the other |
| `path` | agent | The screen. `/orders/:id` is any order, and what comes after `?` does not count |
| `open` | agent | The address of the situation: a path, or a whole `http` address when it is in another app. Optional: without it the case leads nowhere |
| `kind` | agent | `decision` asks for an answer. `default` is a rule every screen follows |
| `covers` | agent | Ids of the documentation it comes from. Not shown on the bar. Optional |
| `status` | bar | `pending`, `right` or `wrong`. Missing means `pending` |
| `messages` | both | The conversation: `{ author: 'person' \| 'agent', created_by, created_at, text }` |
| `answered_at` | bar | When it was answered. `null` while pending |
| `last_answer` | bar | The last answer, who gave it (`answered_by`), and the `given` and `then` it was given to |
| `author` | bar | `person` in a missing case someone added. Missing means `agent` |

To validate it, use the schemas the bar uses. `CaseFileSchema` also puts back to `pending` an answer whose text changed, even with no dev server running:

```ts
import { type CaseFile, CaseFileSchema } from '@turystack/react-reviewer/record'

const { cases }: CaseFile = CaseFileSchema.parse(JSON.parse(text))
const approved = cases.filter(({ kind, status }) => kind === 'decision' && status === 'right')
```

`CaseSchema` and `Case` are one case. Extra keys are kept. A file or a case with an error shows in the list, with its name and the reason, and the others go on working.

The bar puts each value on a line of its own, in the order of the table, a moment after the file is written: two people who answer different cases then never conflict.

### How an agent works with them

**Write** them once the screen exists and before its tests:

1. One case per product decision, in the language of the project and with the words that are on the screen. One situation and one result: "and also" is another case.
2. Only what is true on the screen now. What is not, tell the person instead.
3. What every screen does the same way goes as `default`.
4. Open each `open` address before writing it down.
5. Leave out `status`, `messages`, `answered_at`, `last_answer` and `author`: they belong to the bar.

**Read** the answers and work on them:

1. `wrong`: the reason is in the last of `messages`. If the case is wrong, change `given` or `then`, and it asks again by itself. If the screen is wrong, fix the screen, add a message as `agent` and set `status` to `pending`.
2. `author: "person"` with an empty `then` is a missing case: the text is in `given`. Write `given` and `then`, and move it to the right `group`. It goes back to the person to be answered.
3. `pending`: wait. Never write `right`: it is a person's decision.

**Turn** the ones that are `right` into tests:

1. Each one becomes at least one test, named after its `given` and `then`. The case does not say at which level: choose the cheapest one that proves it.
2. Keep the `id` in a table in your report, next to the test that proves it, with the `covers` ids.
3. `default` cases become tests too, without waiting for an answer.
4. A test that cannot pass without changing `given` or `then` is a decision that changed: change the case and wait for the answer.

Someone may be answering while you write. Read the file again right before saving, change only your cases, and never write back an old copy.

## Documentation

**https://tury.dev/libs/react-reviewer**

## Development

```bash
pnpm install
pnpm typecheck
pnpm check
pnpm test
pnpm build
```

The plugin serves the bar from `dist/client`: after changing `src/client`, build and reload the page. After changing `src/server`, `src/vite` or `src/next`, restart the app's dev server.

## License

[MIT](https://github.com/turystack/react-reviewer/blob/main/LICENSE) © Turystack
