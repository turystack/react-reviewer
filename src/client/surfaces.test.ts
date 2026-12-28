// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { createBar } from './bar.js'
import { createComposer } from './composer.js'
import { handlersOf } from './dom.js'
import type { Draft } from './draft.js'
import { createList, createViewer, fillList } from './list.js'
import { createPositionMenu } from './position-menu.js'
import { CASES_LABEL } from './words.js'

import type { Mark } from '../schema.js'

beforeEach(() => {
	vi.stubGlobal('CSS', {
		escape: (text: string) => text,
	})
})

afterEach(() => {
	document.body.innerHTML = ''
	vi.unstubAllGlobals()
})

const RECT = {
	height: 10,
	width: 10,
	x: 0,
	y: 0,
}

/** A mark as an earlier version wrote it: with a kind and its file names. */
const oldMark: Mark = {
	app: 'shop',
	comment: 'This button should be blue',
	component_files: {},
	components: [
		'OrderTable',
	],
	created_at: '2026-12-22T10:00:00.000Z',
	element: null,
	id: '007',
	kind: 'defect',
	mark: {
		area_in_element: null,
		click_in_element: null,
		covers: [],
		in_document: RECT,
		in_viewport: RECT,
		mode: 'area',
	},
	messages: [],
	number: 7,
	page_title: 'Orders',
	previous_resolutions: [],
	resolution: {
		screens: [
			{
				screenshot: '007-depois.png',
			},
		],
		summary: 'Blue button.',
	},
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
		crop: '007-recorte.png',
		screen: '007-tela.png',
	},
	scroll: {
		containers: [],
		window: {
			x: 0,
			y: 0,
		},
	},
	status: 'resolved',
	url: 'http://shop.localhost/orders',
}

const press = (node: Element | null | undefined) => {
	const click = node && handlersOf(node)?.click
	click?.(new MouseEvent('click'))
}

const byText = (node: Element, text: string) =>
	[
		...node.querySelectorAll('button'),
	].find((button) => button.textContent === text)

const sources = (node: Element) =>
	[
		...node.querySelectorAll('img'),
	].map((image) => image.getAttribute('src')?.split('/').at(-1))

function composer(change: Partial<Draft> = {}) {
	const hooks = {
		onCancel: vi.fn(),
		onChange: vi.fn(),
		onDelete: vi.fn(),
		onMatches: vi.fn(),
		onSave: vi.fn(),
	}
	const { node } = createComposer(
		{
			comment: '',
			editing: null,
			mark: oldMark,
			printRatio: 1,
			scope: {
				type: 'here',
			},
			...change,
		},
		[],
		hooks,
	)
	document.body.append(node)

	return {
		hooks,
		node,
	}
}

it('a mark asks for a comment and how far it reaches, nothing else', () => {
	const { node } = composer()

	expect(
		[
			...node.querySelectorAll('legend'),
		].map(({ textContent }) => textContent),
	).toEqual([
		'Applies to',
	])
})

it('a general note asks only for the comment', () => {
	const { hooks, node } = composer({
		mark: {
			...oldMark,
			mark: null,
		},
		scope: {
			type: 'general',
		},
	})
	const [textarea, ...others] = node.querySelectorAll('textarea, input, select')

	expect(others).toEqual([])
	press(byText(node, 'Save'))
	expect(hooks.onSave).not.toHaveBeenCalled()
	expect(node.querySelector('[role="alert"]')?.textContent).toBe(
		'Write a comment to save.',
	)

	const field = textarea as HTMLTextAreaElement
	field.value = 'Dates are day first '
	handlersOf(field)?.input?.(new InputEvent('input'))
	press(byText(node, 'Save'))
	expect(hooks.onSave).toHaveBeenCalledWith(
		expect.objectContaining({
			comment: 'Dates are day first',
		}),
	)
})

it('leaving with something written asks once more', () => {
	const { hooks, node } = composer()
	const field = node.querySelector('textarea') as HTMLTextAreaElement
	field.value = 'Half a thought'
	handlersOf(field)?.input?.(new InputEvent('input'))
	press(byText(node, 'Cancel'))
	expect(hooks.onCancel).not.toHaveBeenCalled()
	press(byText(node, 'Discard'))
	expect(hooks.onCancel).toHaveBeenCalledOnce()
})

const ROUND = '2026-12-22-rodada-3'

function list(
	marks: Mark[],
	change: Partial<Parameters<typeof createList>[0]> = {},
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
	const view = {
		confirming: null,
		current: null,
		drawn: new Map(),
		filter: 'all' as const,
		here: {
			app: 'shop',
			path: '/',
		},
		missing: null,
		query: '',
		state: {
			rounds: [
				{
					conflicts: [],
					finished_at: null,
					marks,
					mine: true,
					problems: [],
					round: ROUND,
				},
			],
		},
		texts: {},
		toggled: [],
		...change,
	}
	const node = createList(view, hooks)
	document.body.append(node)

	return {
		hooks,
		node,
		pressOn: (name: string) =>
			press(node.querySelector(`[data-key="${name}:${ROUND}/007"]`)),
		view,
	}
}

it('lists and compares a mark from an earlier version by its own file names', () => {
	const { hooks, node, pressOn } = list(
		[
			oldMark,
		],
		{
			toggled: [
				`${ROUND}/007`,
			],
		},
	)

	expect(node.textContent).toContain('Round 3 · Dec 22')
	expect(node.textContent).toContain('Blue button.')
	expect(node.textContent).not.toMatch(/defect/iu)
	expect(sources(node)).toEqual([
		'007-recorte.png',
	])
	pressOn('compare')
	expect(hooks.onCompare).toHaveBeenCalledOnce()

	const viewer = createViewer(
		{
			mark: oldMark,
			round: ROUND,
		},
		'Half a reason',
		{
			onApprove: vi.fn(),
			onClose: vi.fn(),
			onReopen: vi.fn(),
			onText: vi.fn(),
		},
	)
	expect(sources(viewer)).toEqual([
		'007-tela.png',
		'007-depois.png',
	])
	expect(viewer.querySelector('textarea')?.value).toBe('Half a reason')
})

it('a card shows its details only when it opens, and goes to its place', () => {
	const { hooks, node, pressOn } = list([
		oldMark,
	])

	expect(node.querySelector('.badge')?.textContent).toBe('7, to check')
	expect(node.textContent).not.toContain('Blue button.')
	pressOn('toggle')
	expect(hooks.onToggle).toHaveBeenCalledOnce()
	pressOn('jump')
	expect(hooks.onJump).toHaveBeenCalledOnce()
	// A resolved mark is not edited anymore.
	expect(node.querySelector('[data-key^="edit:"]')).toBeNull()
})

it('deleting asks once more, with a way back', () => {
	const { hooks, pressOn } = list([
		oldMark,
	])
	pressOn('delete')
	expect(hooks.onDelete).toHaveBeenLastCalledWith(expect.anything(), false)

	const asked = list(
		[
			oldMark,
		],
		{
			confirming: `${ROUND}/007`,
		},
	)
	asked.pressOn('keep')
	expect(asked.hooks.onDelete).toHaveBeenLastCalledWith(expect.anything(), null)
	press(byText(asked.node, 'Really delete'))
	expect(asked.hooks.onDelete).toHaveBeenLastCalledWith(expect.anything(), true)
})

it('a question from the agent opens the card, with the reply where it was left', () => {
	const { node } = list(
		[
			{
				...oldMark,
				messages: [
					{
						author: 'agent',
						text: 'Which blue?',
					},
				],
				resolution: null,
				status: 'open',
			},
		],
		{
			texts: {
				[`reply:${ROUND}/007`]: 'The one of',
			},
		},
	)

	expect(node.textContent).toContain('Which blue?')
	expect(node.querySelector('textarea')?.value).toBe('The one of')
})

it('drawing again keeps the search field and the cards that did not change', () => {
	const { hooks, node, view } = list([
		oldMark,
		{
			...oldMark,
			comment: 'The total is wrong',
			id: '008',
			number: 8,
		},
	])
	const field = node.querySelector('input')
	const card = node.querySelector(`[data-entry="${ROUND}/008"]`)

	fillList(
		node,
		{
			...view,
			query: 'total',
		},
		hooks,
	)
	expect(node.querySelector('input')).toBe(field)
	expect([
		...node.querySelectorAll('.card'),
	]).toEqual([
		card,
	])

	fillList(
		node,
		{
			...view,
			query: 'nothing like it',
		},
		hooks,
	)
	expect(node.querySelector('.empty')?.textContent).toContain(
		'No marks with “nothing like it”',
	)
	press(byText(node, 'Clear the search'))
	expect(hooks.onSearch).toHaveBeenCalledWith('')
})

it('the menu offers the five positions, by mouse and by arrows', () => {
	const onChoose = vi.fn()
	const onClose = vi.fn()
	const menu = createPositionMenu('bottom', {
		onChoose,
		onClose,
	})
	document.body.append(menu)
	const items = [
		...menu.querySelectorAll('button'),
	]
	const checked = menu.querySelector<HTMLElement>('[aria-checked="true"]')
	const type = (key: string) =>
		document.activeElement?.dispatchEvent(
			new KeyboardEvent('keydown', {
				bubbles: true,
				key,
			}),
		)
	menu.addEventListener('keydown', (event) =>
		handlersOf(menu)?.keydown?.(event),
	)

	expect(items.map(({ textContent }) => textContent)).toEqual([
		'Top left',
		'Top right',
		'Bottom left',
		'Bottom',
		'Bottom right',
	])
	expect(checked?.textContent).toBe('Bottom')

	checked?.focus()
	type('ArrowDown')
	expect(document.activeElement?.textContent).toBe('Bottom right')
	type('ArrowDown')
	expect(document.activeElement?.textContent).toBe('Top left')
	type('ArrowUp')
	expect(document.activeElement?.textContent).toBe('Bottom right')
	press(document.activeElement)
	expect(onChoose).toHaveBeenCalledWith('bottom-right')
	type('Escape')
	expect(onClose).toHaveBeenCalledOnce()
})

it('the bar shows the counts, and closes a round only when it has marks', () => {
	const hooks = {
		onArm: vi.fn(),
		onCases: vi.fn(),
		onDisarm: vi.fn(),
		onFinish: vi.fn(),
		onFold: vi.fn(),
		onList: vi.fn(),
		onMenu: vi.fn(),
		onNote: vi.fn(),
		onPage: vi.fn(),
		onSide: vi.fn(),
	}
	const view = {
		armed: false,
		canFinish: false,
		check: 2,
		folded: false,
		menuOpen: false,
		open: 1,
		panel: null,
		position: 'bottom',
		side: null,
		waitingCases: null,
	} as const
	const bar = createBar(view, hooks)

	expect(bar.querySelector('.count')?.textContent).toBe('1 mark · 2 to check')
	expect(byText(bar, 'Done')?.disabled).toBe(true)
	press(bar.querySelector('[aria-label="Move the bar"]'))
	expect(hooks.onMenu).toHaveBeenCalledOnce()

	// The cases only take room in a project that has them.
	const casesButton = (waitingCases: number | null) =>
		createBar(
			{
				...view,
				waitingCases,
			},
			hooks,
		).querySelector(`[aria-label^="${CASES_LABEL.full}"]`)
	expect(casesButton(null)).toBeNull()
	expect(casesButton(0)?.querySelector('.badge')).toBeNull()
	expect(casesButton(3)?.querySelector('.badge')?.textContent).toBe('3')
	press(casesButton(3))
	expect(hooks.onCases).toHaveBeenCalledOnce()
})

it('in the Design, says which of the two bars it is and goes to the other', () => {
	const onSide = vi.fn()
	const bar = createBar(
		{
			armed: false,
			canFinish: false,
			check: 0,
			folded: false,
			menuOpen: false,
			open: 0,
			panel: null,
			position: 'bottom',
			side: 'app',
			waitingCases: null,
		},
		{
			onSide,
		} as never,
	)
	const [app, page] = bar.querySelectorAll('.sides button')

	expect(app?.getAttribute('aria-pressed')).toBe('true')
	expect(page?.textContent).toBe('Design page')
	handlersOf(page as Element)?.click?.(new MouseEvent('click'))
	expect(onSide).toHaveBeenCalledWith('page')
})

it('a mark made in the Design says so, with the scenario, and shows its app', () => {
	const mark: Mark = {
		...oldMark,
		app: 'backoffice',
		design: {
			scenarios: {
				listOrders: 'empty',
			},
			session: 'mocked',
			url: 'http://blueprint.localhost/design?app=backoffice',
		},
		id: '008',
	}
	const list = createList(
		{
			confirming: null,
			current: null,
			drawn: new Map(),
			filter: 'all',
			here: {
				app: 'shop',
				path: '/',
			},
			missing: null,
			query: '',
			state: {
				rounds: [
					{
						conflicts: [],
						finished_at: null,
						marks: [
							oldMark,
							mark,
						],
						mine: true,
						problems: [],
						round: '2026-12-22-round-1-abcd',
					},
				],
			},
			texts: {},
			toggled: [],
		},
		{} as never,
	)

	expect(
		list.querySelector('[data-entry$="/008"] .meta')?.textContent,
	).toContain('Design')
	expect(
		list.querySelector(
			'[title="Made in the Design (mocked session, listOrders: empty)"]',
		),
	).not.toBeNull()
	expect(
		list.querySelector('[data-entry$="/007"] .meta')?.textContent,
	).not.toContain('Design')
	expect(
		[
			...list.querySelectorAll('.group .small'),
		].some((node) => node.textContent?.startsWith('backoffice /')),
	).toBe(true)
})
