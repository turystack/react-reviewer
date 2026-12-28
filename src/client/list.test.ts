// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { handlersOf } from './dom.js'
import type { Entry } from './entries.js'
import { createList, fillList, type ListView } from './list.js'

import { MarkSchema } from '../schema.js'

const RECT = {
	height: 40,
	width: 100,
	x: 300,
	y: 200,
}
const PLACE = {
	area_in_element: null,
	click_in_element: null,
	covers: [],
	in_document: RECT,
	in_viewport: RECT,
	mode: 'element',
}
const ROUND = '2026-12-22-round-1-k2f9'

const entryOf = (change: object = {}): Entry => ({
	mark: MarkSchema.parse({
		app: 'shop',
		comment: 'Closer together',
		component_files: {},
		components: [],
		created_at: '2026-12-22T10:00:00.000Z',
		element: null,
		id: '001',
		mark: PLACE,
		number: 1,
		page_title: 'Shop',
		resolution: null,
		scope: {
			type: 'here',
		},
		screen: {
			height: 900,
			locale: 'en-US',
			pixel_ratio: 1,
			theme: 'light',
			width: 1440,
		},
		screenshots: {
			crop: '001-crop.png',
			screen: '001-screen.png',
		},
		scroll: {
			containers: [],
			window: {
				x: 0,
				y: 0,
			},
		},
		status: 'open',
		url: 'http://shop.localhost/orders',
		...change,
	}),
	round: ROUND,
})

const THREE = [
	entryOf({
		comment: 'First',
		id: '001',
		number: 1,
	}),
	entryOf({
		comment: 'Second',
		id: '002',
		number: 2,
		status: 'resolved',
	}),
	entryOf({
		comment: 'Third',
		id: '003',
		number: 3,
		status: 'approved',
	}),
]

afterEach(() => {
	document.body.innerHTML = ''
	vi.restoreAllMocks()
})

function open(
	entries: Entry[],
	change: Partial<ListView> = {},
	problems: string[] = [],
) {
	const hooks = {
		onClose: vi.fn(),
		onCompare: vi.fn(),
		onDelete: vi.fn(),
		onEdit: vi.fn(),
		onFilter: vi.fn(),
		onJump: vi.fn(),
		onReply: vi.fn(),
		onSearch: vi.fn(),
		onText: vi.fn(),
		onToggle: vi.fn(),
	}
	const view: ListView = {
		confirming: null,
		current: null,
		drawn: new Map(),
		filter: 'all',
		here: {
			app: 'shop',
			path: '/orders',
		},
		missing: null,
		query: '',
		state: {
			rounds: [
				{
					conflicts: [],
					finished_at: null,
					marks: entries.map(({ mark }) => mark),
					mine: true,
					problems,
					round: ROUND,
				},
			],
		},
		texts: {},
		toggled: [],
		...change,
	}
	const node = createList(view, hooks)
	node.addEventListener('keydown', (event) =>
		handlersOf(node)?.keydown?.(event),
	)
	document.body.append(node)

	return {
		hooks,
		node,
		redraw: (next: Partial<ListView>) =>
			fillList(
				node,
				{
					...view,
					...next,
				},
				hooks,
			),
	}
}

const search = () =>
	document.querySelector<HTMLInputElement>('[data-key="search"]')

const emptyText = (node: Element) => node.querySelector('.empty')?.textContent

function type(key: string) {
	const event = new KeyboardEvent('keydown', {
		bubbles: true,
		cancelable: true,
		key,
	})
	document.activeElement?.dispatchEvent(event)

	return event.defaultPrevented
}

const focused = () => document.activeElement?.getAttribute('data-key')

describe('the filters', () => {
	it('count what each one has, and say which one is on', () => {
		const { hooks, node } = open(THREE, {
			filter: 'check',
		})
		const tabs = [
			...node.querySelectorAll('.tabs button'),
		]

		expect(tabs.map(({ textContent }) => textContent)).toEqual([
			'Open 1',
			'To check 1',
			'Approved 1',
			'All 3',
		])
		expect(tabs.map(({ ariaPressed }) => ariaPressed)).toEqual([
			'false',
			'true',
			'false',
			'false',
		])
		expect(
			[
				...node.querySelectorAll('.card .text'),
			].map(({ textContent }) => textContent),
		).toEqual([
			'Second',
		])
		handlersOf(tabs[2] as Element)?.click?.(new MouseEvent('click'))
		expect(hooks.onFilter).toHaveBeenCalledWith('approved')
	})

	it.each([
		[
			'open',
			'No open marks.',
		],
		[
			'check',
			'Nothing to check.',
		],
		[
			'approved',
			'Nothing approved yet.',
		],
		[
			'all',
			'No marks yet.',
		],
	] as const)('with nothing in %s, says "%s"', (filter, text) => {
		const { node } = open([], {
			filter,
			query: 'total',
		})

		expect(emptyText(node)).toContain(text)
		// There is nothing to search in: clearing would change nothing.
		expect(node.querySelector('[data-key="clear"]')).toBeNull()
	})

	it('says when what is searched for is in another filter', () => {
		const { node } = open(THREE, {
			filter: 'open',
			query: 'third',
		})

		expect(emptyText(node)).toContain('No marks with “third” here, 1 in All.')
	})
})

it('says what could not be read, above the marks', () => {
	const { node } = open(THREE, {}, [
		'001.json is not valid JSON',
	])

	expect(node.querySelector('.scroll')?.firstElementChild).toMatchObject({
		role: 'alert',
		textContent: '001.json is not valid JSON',
	})
	expect(node.querySelectorAll('.card')).toHaveLength(3)
})

it('searches with what is typed in the field', () => {
	const { hooks } = open(THREE, {
		query: 'to',
	})
	const field = search() as HTMLInputElement
	expect(field.value).toBe('to')
	field.value = 'total'
	handlersOf(field)?.input?.(new InputEvent('input'))

	expect(hooks.onSearch).toHaveBeenCalledWith('total')
})

describe('a card', () => {
	const key = `${ROUND}/001`
	const cardIn = (node: Element) =>
		node.querySelector<HTMLElement>(`[data-entry="${key}"]`)

	it('opens with a movement only when it was closed before', () => {
		const { node, redraw } = open(THREE)
		expect(cardIn(node)?.classList.contains('open')).toBe(false)

		redraw({
			toggled: [
				key,
			],
		})
		expect(cardIn(node)?.classList.contains('opening')).toBe(true)

		redraw({
			current: key,
			toggled: [
				key,
			],
		})
		expect(cardIn(node)?.classList.contains('focused')).toBe(true)
		expect(cardIn(node)?.classList.contains('opening')).toBe(false)
	})

	it('whose place was not found opens by itself, and only that one says why', () => {
		const { node } = open(THREE, {
			current: key,
			missing: 'This row is not on the screen.',
		})

		expect(
			[
				...node.querySelectorAll('.card.open'),
			].map((card) => card.getAttribute('data-entry')),
		).toEqual([
			key,
		])
		expect(cardIn(node)?.querySelector('.error')?.textContent).toBe(
			'This row is not on the screen.',
		)
	})
})

describe('by keyboard', () => {
	it('up and down go from card to card, and stop at the ends', () => {
		open(THREE)
		search()?.focus()

		expect(type('ArrowDown')).toBe(true)
		expect(focused()).toBe(`jump:${ROUND}/001`)
		type('ArrowDown')
		type('ArrowDown')
		expect(focused()).toBe(`jump:${ROUND}/003`)
		expect(type('ArrowDown')).toBe(false)
		expect(focused()).toBe(`jump:${ROUND}/003`)
		type('ArrowUp')
		expect(focused()).toBe(`jump:${ROUND}/002`)
	})

	it('up, from outside the cards, stays where it was', () => {
		open(THREE)
		search()?.focus()

		expect(type('ArrowUp')).toBe(false)
		expect(focused()).toBe('search')
	})

	it('up and down stay in the text while a reply is written', () => {
		open([
			entryOf({
				messages: [
					{
						author: 'agent',
						text: 'Which one?',
					},
				],
			}),
		])
		const reply = document.querySelector('textarea')
		reply?.focus()

		expect(type('ArrowDown')).toBe(false)
		expect(document.activeElement).toBe(reply)
	})

	it('Tab goes around inside the list, and Escape closes it', () => {
		vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([
			new DOMRect(0, 0, 10, 10),
		] as never)
		const { hooks, node } = open([])
		const last = [
			...node.querySelectorAll<HTMLElement>('button'),
		].at(-1)
		last?.focus()

		expect(type('Tab')).toBe(true)
		expect(document.activeElement).toBe(search())
		expect(hooks.onClose).not.toHaveBeenCalled()
		expect(type('Escape')).toBe(true)
		expect(hooks.onClose).toHaveBeenCalledOnce()
	})
})
