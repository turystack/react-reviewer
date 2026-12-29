export const STYLES = `
:host {
  --ink: #1b1b1d;
  --soft: #5b5b62;
  --line: rgb(20 20 25 / 12%);
  --edge: rgb(20 20 25 / 34%);
  --paper: #ffffff;
  --tray: #f4f4f5;
  --wash: #ebebee;
  --pen: #1c8235;
  --pen-ink: #ffffff;
  --pen-wash: #e2f1e6;
  --done: #7333cc;
  --done-ink: #ffffff;
  --done-wash: #eee6fa;
  --alert: #b42318;
  --alert-wash: #fceae8;
  --shadow: 0 1px 2px rgb(15 15 20 / 8%), 0 12px 32px rgb(15 15 20 / 16%);
  color-scheme: light;
}
:host([data-theme="dark"]) {
  --ink: #ededef;
  --soft: #ababb2;
  --line: rgb(255 255 255 / 11%);
  --edge: rgb(255 255 255 / 32%);
  --paper: #252528;
  --tray: #1a1a1c;
  --wash: #333337;
  --pen: #28bd4d;
  --pen-ink: #06210f;
  --pen-wash: #1d3a26;
  --done: #b98cf2;
  --done-ink: #1b0a33;
  --done-wash: #35264d;
  --alert: #ff9a8f;
  --alert-wash: #44231f;
  --shadow: 0 12px 36px rgb(0 0 0 / 55%);
  color-scheme: dark;
}
*, *::before, *::after { box-sizing: border-box; }
.root {
  color: var(--ink);
  font: 400 13px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  letter-spacing: 0;
  text-align: left;
}
p { margin: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
button, textarea, select, input { font: inherit; color: inherit; margin: 0; }
button {
  align-items: center;
  background: none;
  border: 0;
  border-radius: 7px;
  cursor: pointer;
  display: inline-flex;
  gap: 6px;
  height: 32px;
  justify-content: center;
  padding: 0 12px;
  transition: background-color .12s, color .12s, opacity .12s;
  white-space: nowrap;
}
button:hover, button[aria-expanded="true"]:not(.fold, .cover) { background: var(--wash); }
button:disabled { cursor: not-allowed; opacity: .5; }
button:focus-visible, select:focus-visible, textarea:focus-visible, input:focus-visible {
  outline: 2px solid var(--pen);
  outline-offset: 1px;
}
button.main { background: var(--pen); color: var(--pen-ink); font-weight: 600; }
button.done { background: var(--done); color: var(--done-ink); font-weight: 600; }
button:is(.main, .done):hover { filter: brightness(1.08); }
button.check { background: var(--done-wash); color: var(--done); font-weight: 600; }
button.check:hover { background: var(--done); color: var(--done-ink); }
button.quiet { border: 1px solid var(--line); }
button.danger { color: var(--alert); }
button.danger:hover { background: var(--alert-wash); }
button.square { color: var(--soft); padding: 0; width: 32px; }
button.square:hover { color: var(--ink); }
.icon { fill: none; flex: none; height: 16px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.75; width: 16px; }
.icon.position { height: 20px; stroke-width: 1.6; width: 20px; }
.icon.position path + path { stroke-width: 3.2; }
kbd { border: 1px solid currentColor; border-radius: 4px; font: inherit; font-size: 11px; line-height: 1; opacity: .75; padding: 2px 4px; }
[tabindex="-1"]:focus { outline: none; }
.space { flex: 1; }
.small, .error { color: var(--soft); font-size: 12px; line-height: 16px; }
.error { color: var(--alert); }
.surface { background: var(--paper); border: 1px solid var(--line); box-shadow: var(--shadow); pointer-events: auto; position: fixed; }

.bar { align-items: center; border-radius: 12px; display: flex; gap: 2px; max-width: calc(100vw - 16px); padding: 4px; user-select: none; }
.bar button { border-radius: 8px; }
.bar .count { color: var(--soft); font-variant-numeric: tabular-nums; padding: 0 8px; white-space: nowrap; }
.bar .count strong { color: var(--ink); font-weight: 600; }
.bar .hint { padding: 0 8px; white-space: nowrap; }
.sides { background: var(--wash); border-radius: 8px; display: flex; margin-right: 6px; padding: 2px; }
.bar .sides button { border-radius: 6px; color: var(--soft); height: 28px; padding: 0 10px; }
.sides button[aria-pressed="true"] { background: var(--paper); box-shadow: 0 1px 2px rgb(15 15 20 / 18%); color: var(--ink); font-weight: 600; }
.bar.folded, .bar.folded button { border-radius: 999px; }
.badge, .marker { background: var(--pen); border-radius: 999px; color: var(--pen-ink); font-size: 11px; font-variant-numeric: tabular-nums; font-weight: 700; line-height: 20px; }
.badge { align-items: center; display: inline-flex; flex: none; gap: 2px; height: 20px; justify-content: center; min-width: 20px; padding: 0 6px; }
.badge .icon { height: 11px; margin-left: -1px; stroke-width: 3; width: 11px; }
.badge.check, .marker.resolved { background: var(--done); color: var(--done-ink); }
.badge.approved { background: var(--done-wash); color: var(--done); }
.short { display: none; }

.outline { border: 2px solid var(--pen); border-radius: 4px; pointer-events: none; position: fixed; }
.outline.area { background: rgb(28 130 53 / 10%); }
.outline.match { border-style: dashed; }
.outline .tag { background: var(--pen); border-radius: 4px; bottom: calc(100% + 4px); color: var(--pen-ink); font-size: 11px; font-weight: 600; left: -2px; max-width: 320px; overflow: hidden; padding: 1px 6px; position: absolute; text-overflow: ellipsis; white-space: nowrap; }
.outline.low .tag { bottom: auto; top: calc(100% + 4px); }
.outline.pulse { animation: pulse 1.1s ease-out 3; }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 rgb(40 189 77 / 65%); } 100% { box-shadow: 0 0 0 20px rgb(40 189 77 / 0%); } }
.marker { border: 2px solid var(--paper); box-shadow: 0 1px 4px rgb(0 0 0 / 35%); height: 24px; min-width: 24px; padding: 0 5px; pointer-events: auto; position: fixed; }
.marker:hover { background: var(--pen); filter: brightness(1.12); }
.marker.resolved:hover { background: var(--done); }

.menu { border-radius: 12px; display: grid; padding: 4px; }
.menu button { border-radius: 8px; justify-content: start; padding: 0 12px 0 8px; }
.menu button[aria-checked="true"] { background: var(--wash); font-weight: 600; }
.menu button[aria-checked="true"] .icon { color: var(--pen); }

textarea, select, .search { background: var(--paper); border: 1px solid var(--line); border-radius: 8px; width: 100%; }
textarea { display: block; line-height: 20px; min-height: 76px; padding: 8px 12px; resize: vertical; }
select { height: 32px; padding: 0 8px; }
textarea:focus-visible { border-color: var(--pen); outline-offset: -1px; outline-width: 1px; }
::placeholder { color: var(--soft); opacity: 1; }
.composer { background: var(--tray); border-radius: 14px; display: grid; gap: 12px; max-height: calc(100vh - 16px); overflow: auto; padding: 12px; width: min(360px, calc(100vw - 16px)); }
.composer .head { align-items: center; display: flex; gap: 8px; }
.composer h2 { flex: 1; font-size: 13px; font-weight: 600; margin: 0; min-width: 0; overflow-wrap: anywhere; padding-left: 4px; }
.composer .badge + h2 { padding: 0; }
.composer .head .square { align-self: start; height: 28px; width: 28px; }
.composer textarea { font-size: 14px; min-height: 84px; }
fieldset { border: 0; margin: 0; min-width: 0; padding: 0 4px; }
legend { color: var(--soft); font-size: 12px; margin-bottom: 4px; padding: 0; }
.choice { align-items: center; cursor: pointer; display: flex; gap: 8px; min-height: 24px; }
.choice input { accent-color: var(--pen); flex: none; height: 16px; margin: 0; width: 16px; }
.nested { display: grid; gap: 4px; margin: 4px 0 0 24px; }
.foot { align-items: center; display: flex; gap: 4px; }

.list { background: var(--tray); border-radius: 14px; display: flex; flex-direction: column; overflow: hidden; right: 8px; width: min(440px, calc(100vw - 16px)); }
.list.left { left: 8px; right: auto; }
.list > header { align-items: center; display: flex; gap: 12px; padding: 8px 8px 8px 16px; }
.list h2 { font-size: 15px; font-weight: 600; margin: 0; white-space: nowrap; }
.search { align-items: center; color: var(--soft); display: flex; flex: 1; gap: 8px; height: 32px; min-width: 0; padding-left: 10px; }
.search:focus-within { border-color: var(--pen); box-shadow: inset 0 0 0 1px var(--pen); }
.search input { background: none; border: 0; color: var(--ink); flex: 1; height: 100%; min-width: 0; outline: 0; padding: 0; }
.search input::-webkit-search-cancel-button { appearance: none; background: var(--soft); cursor: pointer; height: 32px; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M7 7l10 10M17 7L7 17'/%3E%3C/svg%3E") center / 14px no-repeat; width: 28px; }
.tabs { display: flex; gap: 2px; padding: 0 12px 4px; }
.tabs button { color: var(--soft); height: 28px; padding: 0 10px; }
.tabs button span { font-variant-numeric: tabular-nums; }
.tabs button[aria-pressed="true"] { background: var(--wash); color: var(--ink); font-weight: 600; }
.scroll { flex: 1; overflow: auto; overscroll-behavior: contain; padding: 0 12px 12px; scroll-padding: 44px 0 12px; }
.scroll > .error { padding: 8px 4px; }
.group { align-items: baseline; background: var(--tray); display: flex; gap: 8px; margin: 0; padding: 12px 4px 8px; position: sticky; top: 0; z-index: 3; }
.group h3 { flex: none; font-size: 13px; font-weight: 600; margin: 0; max-width: 100%; overflow-wrap: anywhere; }
.group .small { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.group .small:last-child { flex: none; font-variant-numeric: tabular-nums; }
.empty { color: var(--soft); display: grid; gap: 12px; justify-items: center; padding: 48px 24px; text-align: center; text-wrap: balance; }

.card { background: var(--paper); border: 1px solid var(--line); border-radius: 12px; margin-bottom: 8px; padding: 8px; position: relative; transition: border-color .12s; }
.card:has(> .cover):hover { border-color: var(--edge); }
.card.focused { border-color: var(--pen); box-shadow: 0 0 0 1px var(--pen); }
.card .cover { border-radius: 11px; height: auto; inset: 0; padding: 0; position: absolute; }
.card .cover:hover { background: none; }
.card .cover:focus-visible { outline-offset: 2px; }
/* The card is one target: what sits on it lets the press through, except its own controls. */
.card > :not(.cover) { pointer-events: none; position: relative; }
.card :is(button, textarea, .more) { pointer-events: auto; }
.mark { column-gap: 12px; display: grid; grid-template-columns: 104px minmax(0, 1fr); }
.mark > .badge { box-shadow: 0 0 0 2px var(--paper); left: 4px; position: absolute; top: 4px; z-index: 1; }
.thumb { background: var(--wash); border-radius: 6px; color: var(--soft); display: grid; height: 72px; overflow: clip; place-items: center; }
/* What a small screenshot leaves empty looks like the page it came from. */
.thumb.ready.light { background: #ffffff; }
.thumb.ready.dark { background: #101012; }
.thumb img { grid-area: 1 / 1; height: 100%; object-fit: cover; opacity: 0; transition: opacity .16s; width: 100%; }
.thumb img.framed { height: auto; max-width: none; position: absolute; }
.thumb.ready img { opacity: 1; }
.thumb.ready .icon { display: none; }
.thumb .icon { grid-area: 1 / 1; height: 20px; opacity: 0; width: 20px; }
.thumb:is(.lost, .none) .icon { opacity: 1; }
.thumb::after { border: 1px solid var(--line); border-radius: 6px; content: ""; inset: 0; position: absolute; }
.body { display: grid; grid-template-rows: 1fr 28px; min-height: 72px; }
.text { font-size: 14px; line-height: 20px; }
.mark:not(.open) .text { -webkit-box-orient: vertical; -webkit-line-clamp: 2; display: -webkit-box; max-height: 40px; overflow: hidden; }
.mark.open .text { padding-bottom: 4px; }
.row { align-items: center; display: flex; gap: 4px; min-width: 0; }
.meta { margin-right: 4px; }
.row button { height: 28px; }
.row .square { width: 28px; }
.meta { color: var(--soft); display: flex; flex: 1; font-size: 12px; gap: 8px; min-width: 0; white-space: nowrap; }
.meta > * { flex: none; }
.meta .what, .meta .by { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; }
.meta .by { flex: none; max-width: 72px; }
.tools { display: flex; }
@media (hover: hover) {
  .card:not(:hover, :focus-within) .tools { opacity: 0; position: absolute; }
}
.fold .icon, .toggle .icon { transition: transform .16s; }
.fold[aria-expanded="false"] .icon { transform: rotate(-90deg); }
.toggle[aria-expanded="true"] .icon { transform: rotate(180deg); }
.toggle.square[aria-expanded="true"] { background: none; }
.sure { align-items: center; display: flex; flex: 1; gap: 4px; }
.sure span { color: var(--ink); flex: 1; }
.more { border-top: 1px solid var(--line); cursor: auto; display: grid; gap: 12px; grid-column: 1 / -1; margin-top: 8px; padding: 12px 4px 4px; }
.card.opening .more { animation: rise .16s cubic-bezier(.22, 1, .36, 1); }
@keyframes rise { from { opacity: 0; transform: translateY(-4px); } }
.facts { display: flex; flex-wrap: wrap; gap: 0 12px; }
.more img { border: 1px solid var(--line); border-radius: 8px; display: block; width: 100%; }
.talk { display: grid; gap: 12px; }
.say { column-gap: 8px; display: grid; grid-template-columns: 24px minmax(0, 1fr); }
.say .who { background: var(--wash); border-radius: 7px; color: var(--soft); display: grid; height: 24px; place-items: center; width: 24px; }
.say.person .who { background: var(--ink); border-radius: 999px; color: var(--paper); }
.say .who .icon { height: 14px; width: 14px; }
.say b { font-weight: 600; line-height: 24px; }
.say .small { margin-left: 8px; }
.say p { grid-column: 2; }
.reply { display: grid; gap: 8px; }
.reply textarea { min-height: 56px; }

.case { align-items: center; column-gap: 8px; display: grid; grid-template-columns: minmax(0, 1fr) auto; padding: 8px 8px 8px 12px; }
.case .words { display: grid; gap: 2px; padding: 4px 0; }
.case .given { color: var(--soft); line-height: 18px; }
.case .words .icon { height: 14px; margin-left: 4px; vertical-align: -2px; width: 14px; }
.case .then { font-size: 14px; font-weight: 500; line-height: 20px; }
.case.answered .then, .case.default .then { font-weight: 400; }
.case .answers { display: grid; }
.case .answers button { color: var(--soft); font-size: 12px; height: 28px; padding: 0 10px; }
.case .answers button:hover { color: var(--ink); }
.case .answers button.danger { color: var(--alert); }
.case .answers .right:hover { background: var(--pen-wash); color: var(--pen); }
.case .answers .wrong:hover { background: var(--alert-wash); color: var(--alert); }
.case .answers button[aria-pressed="true"] { background: var(--pen-wash); color: var(--pen); font-weight: 600; }
.case .answers .wrong[aria-pressed="true"] { background: var(--alert-wash); color: var(--alert); }
.case > :is(.talk, .reply, .small) { grid-column: 1 / -1; margin: 4px 0; }
.case .talk { border-top: 1px solid var(--line); margin-top: 8px; padding-top: 8px; pointer-events: auto; }
.cases .feature { align-items: baseline; display: flex; gap: 8px; padding: 16px 4px 0; }
.cases .feature h2 { white-space: normal; }
.fold { color: var(--soft); margin: 8px 0; padding: 0 12px 0 4px; }
.missing { margin-top: 12px; }
.missing > select { margin-bottom: 8px; }

.veil { background: rgb(12 12 16 / 55%); inset: 0; pointer-events: auto; position: fixed; }
.viewer { background: var(--tray); border-radius: 14px; display: grid; gap: 12px; grid-template-rows: auto minmax(0, 1fr) auto; inset: 24px; margin: auto; max-width: 1560px; padding: 12px; }
.viewer > header { align-items: start; display: flex; gap: 12px; padding-left: 4px; }
.viewer > header > .badge { margin-top: 6px; }
.viewer > header > div { flex: 1; max-height: 96px; min-width: 0; overflow: auto; padding-top: 5px; }
.viewer h2 { font-size: 15px; font-weight: 600; line-height: 22px; margin: 0; max-width: 90ch; overflow-wrap: anywhere; }
.compare { display: grid; gap: 12px; grid-template-columns: 1fr 1fr; min-height: 0; overflow: auto; }
.compare.single { grid-template-columns: 1fr; }
.compare > div { display: grid; align-content: start; gap: 12px; min-width: 0; }
.compare figure { display: grid; gap: 4px; margin: 0; }
.compare figcaption { background: var(--tray); font-weight: 600; padding: 4px; position: sticky; top: 0; }
.compare img { background: var(--wash); border: 1px solid var(--line); border-radius: 8px; display: block; min-height: 80px; width: 100%; }
.decide { align-items: start; display: grid; gap: 12px 24px; grid-template-columns: 1fr 1fr; padding: 4px; }
.decide > :only-child { grid-column: 1 / -1; }
.decide .talk { max-height: 30vh; overflow: auto; }

.toast { align-items: center; border-radius: 12px; display: flex; gap: 8px; max-width: min(520px, calc(100vw - 24px)); padding: 4px 4px 4px 12px; }
.toast span { padding: 6px 0; }
.enter { animation: enter .18s cubic-bezier(.22, 1, .36, 1); }
@keyframes enter { from { opacity: 0; transform: translateY(6px); } }
.hidden { display: none !important; }
.unseen { clip-path: inset(50%); height: 1px; overflow: hidden; position: absolute; width: 1px; }
@media (max-width: 640px) {
  .bar { gap: 0; }
  .bar button { padding: 0 9px; }
  .bar button.square { padding: 0; }
  .bar kbd, .bar .count, .bar .full { display: none; }
  .bar .short { display: inline; }
  .bar .hint { flex: 1; line-height: 1.25; padding: 0 6px; white-space: normal; }
  .tabs button { padding: 0 8px; }
  .mark { grid-template-columns: 80px minmax(0, 1fr); }
  .thumb { height: 56px; }
  .viewer { inset: 8px; }
  .compare, .decide { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  .outline.pulse { box-shadow: 0 0 0 6px rgb(40 189 77 / 45%); }
}
`
