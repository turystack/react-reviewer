import { asksReply, button, type CardHooks, cardOf, replyName } from './card.js'
import { keepTabInside } from './composer.js'
import { element, icon } from './dom.js'
import { entriesOf, FILTERS, keyOf, type ListFilter } from './entries.js'
import { type Here, screensOf, search } from './screens.js'

import type { ReviewState, RoundState } from '../schema.js'

export { createViewer } from './viewer.js'

export type ListHooks = CardHooks & {
	onClose: () => void
	onFilter: (filter: ListFilter) => void
	onSearch: (query: string) => void
}

export type ListView = {
	confirming: string | null
	current: string | null
	/** Cards already drawn: one that did not change keeps its node, and its image. */
	drawn: Map<
		string,
		{
			node: HTMLElement
			signature: string
		}
	>
	filter: ListFilter
	here: Here
	/** Why the current mark could not be reached. */
	missing: string | null
	query: string
	state: ReviewState
	texts: Readonly<Record<string, string>>
	toggled: string[]
}

const TABS: [
	ListFilter,
	string,
][] = [
	[
		'open',
		'Open',
	],
	[
		'check',
		'To check',
	],
	[
		'approved',
		'Approved',
	],
	[
		'all',
		'All',
	],
]

const EMPTY: Record<ListFilter, string> = {
	all: 'No marks yet. Press Review and click what you want to comment on.',
	approved: 'Nothing approved yet. A mark comes here after you check it.',
	check: 'Nothing to check. A mark comes here when your agent resolves it.',
	open: 'No open marks. Press Review to make one.',
}

function problemsOf(rounds: RoundState[]): HTMLElement[] {
	return rounds.flatMap(({ problems }) =>
		problems.map((problem) =>
			element(
				'p',
				{
					attributes: {
						role: 'alert',
					},
					class: 'error',
				},
				problem,
			),
		),
	)
}

/** Up and down go from card to card; the rest is what Tab is for. */
function moveBetweenCards(event: KeyboardEvent, list: HTMLElement) {
	const step = {
		ArrowDown: 1,
		ArrowUp: -1,
	}[event.key]
	const from = event.composedPath()[0]

	if (!step || from instanceof HTMLTextAreaElement) {
		return
	}

	const cards = [
		...list.querySelectorAll('.card'),
	]
	const index = cards.findIndex((card) => card.contains(from as Node))
	const next = cards[index < 0 ? (step > 0 ? 0 : -1) : index + step]

	if (next) {
		event.preventDefault()
		next.querySelector<HTMLElement>('button:not([tabindex="-1"])')?.focus()
	}
}

/** Draws what is under the search field, which stays as it is while someone types. */
export function fillList(
	list: HTMLElement,
	view: ListView,
	hooks: ListHooks,
): void {
	const all = entriesOf(view.state)
	const found = search(all, view.query)
	const shown = found.filter(({ mark }) => FILTERS[view.filter](mark))
	const cards = screensOf(shown, all, view.here).flatMap(
		({ entries, route, title }) => [
			element(
				'div',
				{
					class: 'group',
				},
				element('h3', {}, title),
				element(
					'span',
					{
						class: 'small',
					},
					route ?? '',
				),
				element(
					'span',
					{
						attributes: {
							title: `${entries.length} here`,
						},
						class: 'small',
					},
					String(entries.length),
				),
			),
			...entries.map((entry) => {
				const key = keyOf(entry)
				const current = view.current === key
				const card = {
					confirming: view.confirming === key,
					current,
					missing: current ? view.missing : null,
					open:
						view.toggled.includes(key) !==
						(asksReply(entry.mark) || (current && view.missing !== null)),
				}
				const signature = JSON.stringify([
					card,
					entry,
				])
				const before = view.drawn.get(key)

				if (before?.signature === signature) {
					return before.node
				}

				const node = cardOf(
					entry,
					{
						...card,
						reply: view.texts[replyName(entry)] ?? '',
					},
					hooks,
				)

				if (card.open && before && !before.node.matches('.open')) {
					node.classList.add('opening')
				}

				view.drawn.set(key, {
					node,
					signature,
				})

				return node
			}),
		],
	)
	const empty =
		shown.length === 0 &&
		element(
			'div',
			{
				class: 'empty',
			},
			element(
				'p',
				{},
				view.query && all.length > 0
					? `No marks with “${view.query}”${found.length > 0 ? ` here, ${found.length} in All` : ''}.`
					: EMPTY[view.filter],
			),
			view.query &&
				all.length > 0 &&
				button('Clear the search', 'clear', () => hooks.onSearch(''), {
					class: 'quiet',
				}),
		)

	list.querySelector('.tabs')?.replaceChildren(
		...TABS.map(([filter, label]) => {
			const tab = button(`${label} `, `filter:${filter}`, () =>
				hooks.onFilter(filter),
			)
			tab.ariaPressed = String(view.filter === filter)
			tab.append(
				element(
					'span',
					{},
					String(found.filter(({ mark }) => FILTERS[filter](mark)).length),
				),
			)

			return tab
		}),
	)
	list.querySelector('.scroll')?.replaceChildren(
		...problemsOf(view.state.rounds),
		...(empty
			? [
					empty,
				]
			: cards),
	)
}

export function createList(view: ListView, hooks: ListHooks): HTMLElement {
	const field = element('input', {
		attributes: {
			'aria-label': 'Search by number or text',
			autocomplete: 'off',
			'data-key': 'search',
			placeholder: 'Search',
			spellcheck: 'false',
			type: 'search',
		},
		on: {
			input: () => hooks.onSearch(field.value),
		},
	})
	field.value = view.query

	const list: HTMLElement = element(
		'aside',
		{
			attributes: {
				'aria-label': 'List of marks',
				role: 'dialog',
				tabindex: '-1',
			},
			class: 'surface list',
			on: {
				keydown: (event) => {
					if (event.key === 'Escape') {
						event.preventDefault()
						hooks.onClose()
					} else {
						moveBetweenCards(event, list)
						keepTabInside(event, list)
					}
				},
			},
		},
		element(
			'header',
			{},
			element('h2', {}, 'Marks'),
			element(
				'label',
				{
					class: 'search',
				},
				icon('search'),
				field,
			),
			button(icon('close'), 'close', hooks.onClose, {
				class: 'square',
				label: 'Close the list',
			}),
		),
		element('div', {
			class: 'tabs',
		}),
		element('div', {
			class: 'scroll',
		}),
	)
	fillList(list, view, hooks)

	return list
}
