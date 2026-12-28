// @vitest-environment jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	type MockInstance,
	vi,
} from 'vitest'

import { type Case, CaseSchema, type CasesState } from '../case-schema.js'
import {
	type Mark,
	type MarkChange,
	MarkSchema,
	type NewMark,
	type PageState,
} from '../schema.js'

const ROUND = '2026-12-22-round-1'
const FILE = 'order.json'

const { api, onDiskChange, takePrint } = vi.hoisted(() => ({
	api: {
		addCase: vi.fn(),
		answerCase: vi.fn(),
		cases: vi.fn(),
		change: vi.fn(),
		create: vi.fn(),
		finish: vi.fn(),
		page: vi.fn(),
		remove: vi.fn(),
		removeCase: vi.fn(),
		rounds: vi.fn(),
	},
	onDiskChange: vi.fn(),
	takePrint: vi.fn(),
}))

vi.mock('./api.js', async (original) => ({
	...(await original<typeof import('./api.js')>()),
	api,
	onDiskChange,
}))
vi.mock('./print.js', () => ({
	takePrint,
}))

/** What the dev server has: the bar reads it again after each change. */
let marks: Mark[]
let cases: (Case & {
	on_screen: boolean
})[]
let conflicts: string[]

const markOf = (number: number, change: object = {}): Mark =>
	MarkSchema.parse({
		app: 'shop',
		comment: `Comment ${number}`,
		component_files: {},
		components: [],
		created_at: '2026-12-22T10:00:00.000Z',
		element: null,
		id: `00${number}`,
		mark: null,
		number,
		page_title: 'Orders',
		resolution: null,
		scope: {
			type: 'here',
		},
		screen: {
			height: 800,
			locale: 'en',
			pixel_ratio: 1,
			theme: 'light',
			width: 1200,
		},
		screenshots: {
			crop: null,
			screen: null,
		},
		scroll: {
			containers: [],
			window: {
				x: 0,
				y: 0,
			},
		},
		status: 'open',
		url: window.location.href,
		...change,
	})

const RECT = {
	height: 20,
	width: 80,
	x: 100,
	y: 100,
}

/** A mark on the button of the page with this name. */
const markOn = (number: number, name: string, change: object = {}) =>
	markOf(number, {
		element: {
			in_repeated_item: false,
			inside_dialog: null,
			name,
			near: [
				'Orders',
			],
			near_only_here: [],
			role: 'button',
			selector: `#${name.toLowerCase()}`,
			tag: 'button',
			text: name,
		},
		mark: {
			area_in_element: null,
			click_in_element: null,
			covers: [],
			in_document: RECT,
			in_viewport: RECT,
			mode: 'element',
		},
		...change,
	})

/** Where nothing like it is on the page, not even by position. */
const NOWHERE = {
	mark: {
		area_in_element: null,
		click_in_element: null,
		covers: [],
		in_document: {
			...RECT,
			y: 700,
		},
		in_viewport: {
			...RECT,
			y: 700,
		},
		mode: 'element',
	},
}

const caseOf = (id: string, change: object = {}) => ({
	...CaseSchema.parse({
		given: `Given ${id}`,
		group: 'Refund',
		id,
		kind: 'decision',
		path: '/',
		then: 'It works',
		...change,
	}),
	on_screen: true,
})

const casesState = (): CasesState => ({
	files: [
		{
			app: 'shop',
			cases,
			conflict: false,
			feature: 'Orders',
			file: FILE,
			problems: [],
		},
	],
})

const pageState = (): PageState => ({
	can_finish: marks.length > 0,
	check: marks.filter(({ status }) => status === 'resolved').length,
	conflicts,
	entries: marks
		.filter(({ mark }) => mark !== null)
		.map((mark) => ({
			mark,
			round: ROUND,
		})),
	open: marks.filter(({ status }) => status === 'open').length,
	waiting_cases: cases.filter(({ status }) => status === 'pending').length,
})

function serve() {
	api.page.mockImplementation(async () => pageState())
	api.rounds.mockImplementation(async () => ({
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
	}))
	api.cases.mockImplementation(async () => casesState())
	api.create.mockImplementation(async (mark: NewMark) => {
		const saved = {
			...mark,
			created_at: '2026-12-22T10:00:00.000Z',
			id: '009',
			messages: [],
			number: 9,
			previous_resolutions: [],
			resolution: null,
			screenshots: {
				crop: null,
				screen: null,
			},
			status: 'open' as const,
		}
		marks = [
			...marks,
			saved,
		]

		return {
			mark: saved,
			round: ROUND,
		}
	})
	api.change.mockImplementation(
		async (_: string, id: string, change: MarkChange) => {
			marks = marks.map((mark) =>
				mark.id === id
					? {
							...mark,
							...(change.action === 'edit'
								? {
										comment: change.comment,
									}
								: change.action === 'approve'
									? {
											status: 'approved' as const,
										}
									: {
											messages: [
												...mark.messages,
												{
													author: 'owner' as const,
													text: change.comment,
												},
											],
											status:
												change.action === 'reopen'
													? ('reopened' as const)
													: mark.status,
										}),
						}
					: mark,
			)
		},
	)
	api.remove.mockImplementation(async (_: string, id: string) => {
		marks = marks.filter((mark) => mark.id !== id)
	})
	api.finish.mockImplementation(async () => ({
		marks: marks.length,
	}))
	api.answerCase.mockImplementation(
		async (
			_: string,
			id: string,
			{
				answer,
			}: {
				answer: Case['status']
			},
		) => {
			cases = cases.map((entry) =>
				entry.id === id
					? {
							...entry,
							status: answer,
						}
					: entry,
			)
		},
	)
	api.addCase.mockResolvedValue(undefined)
	api.removeCase.mockImplementation(async (_: string, id: string) => {
		cases = cases.filter((entry) => entry.id !== id)
	})
}

/** jsdom has no layout. A page element says its place; the bar's have a size by class. */
const SIZES: Record<
	string,
	[
		number,
		number,
	]
> = {
	bar: [
		400,
		40,
	],
	composer: [
		300,
		200,
	],
	list: [
		360,
		600,
	],
	menu: [
		160,
		200,
	],
	toast: [
		200,
		30,
	],
}

function rectFor(node: Element): DOMRect {
	const written = node.getAttribute('data-rect')

	if (written) {
		const [x, y, width, height] = written.split(' ').map(Number)

		return new DOMRect(x, y, width, height)
	}

	const size = Object.entries(SIZES).find(([name]) =>
		node.classList.contains(name),
	)?.[1]
	const { left, top } = (node as HTMLElement).style

	return new DOMRect(
		Number.parseFloat(left) || 0,
		Number.parseFloat(top) || 0,
		...(size ?? [
			0,
			0,
		]),
	)
}

let listen: MockInstance<typeof window.addEventListener>
let observers: MutationObserver[]

const PAGE = `
	<main>
		<h1 data-rect="0 0 1200 50">Orders</h1>
		<button id="save" data-rect="100 100 80 20">Save</button>
		<button id="send" data-rect="300 100 80 20">Send</button>
	</main>
`

beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime('2026-12-22T12:00:00.000Z')
	marks = []
	cases = []
	conflicts = []
	serve()
	takePrint.mockImplementation(async () => {
		const canvas = document.createElement('canvas')
		canvas.width = 1200
		canvas.height = 800

		return {
			canvas,
			ratio: 1,
		}
	})
	window.history.replaceState(null, '', '/')
	document.body.innerHTML = PAGE
	document.adoptedStyleSheets = []
	document.elementsFromPoint = (x, y) => [
		...[
			...document.body.querySelectorAll('[data-rect]'),
		]
			.filter((node) => {
				const rect = rectFor(node)

				return (
					x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
				)
			})
			.reverse(),
		document.body,
		document.documentElement,
	]
	observers = []
	const Observer = MutationObserver
	vi.stubGlobal(
		'MutationObserver',
		class extends Observer {
			constructor(callback: MutationCallback) {
				super(callback)
				observers.push(this)
			}
		},
	)
	vi.stubGlobal(
		'CSSStyleSheet',
		class {
			replaceSync = vi.fn()
		},
	)
	vi.stubGlobal('CSS', {
		escape: (text: string) => text.replace(/["\\]/gu, '\\$&'),
	})
	vi.stubGlobal('matchMedia', () => new EventTarget())
	vi.stubGlobal('innerWidth', 1200)
	vi.stubGlobal('innerHeight', 800)
	listen = vi.spyOn(window, 'addEventListener')
	vi.spyOn(window, 'focus').mockImplementation(() => {})
	vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
	vi.spyOn(document, 'hasFocus').mockReturnValue(true)
	Element.prototype.scrollIntoView = vi.fn()
	Element.prototype.scrollTo = vi.fn()
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
		function (this: Element) {
			return rectFor(this)
		},
	)
	vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([
		new DOMRect(0, 0, 10, 10),
	] as unknown as DOMRectList)
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
		(() => ({
			drawImage: vi.fn(),
			fillRect: vi.fn(),
			getImageData: () => ({
				data: [
					255,
					255,
					255,
				],
			}),
			scale: vi.fn(),
			setLineDash: vi.fn(),
			strokeRect: vi.fn(),
		})) as never,
	)
	vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(
		function (this: HTMLCanvasElement) {
			return `image ${this.width}x${this.height}`
		},
	)
})

afterEach(() => {
	// The bar lives as long as the page: here, until the next test.
	for (const [type, listener, options] of listen.mock.calls) {
		window.removeEventListener(type, listener, options)
	}

	for (const observer of observers) {
		observer.disconnect()
	}

	document.querySelector('[data-react-reviewer]')?.remove()
	document.body.innerHTML = ''
	sessionStorage.clear()
	localStorage.clear()
	vi.useRealTimers()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	vi.resetAllMocks()
})

const hostOf = () =>
	document.querySelector('[data-react-reviewer]') as HTMLElement
const shadow = () => hostOf().shadowRoot as ShadowRoot
const find = <Found extends Element = HTMLElement>(selector: string) =>
	shadow().querySelector<Found>(selector)
const all = (selector: string) => [
	...shadow().querySelectorAll<HTMLElement>(selector),
]
const button = (name: string) =>
	all('button').find((item) =>
		(item.getAttribute('aria-label') ?? item.textContent)?.startsWith(name),
	) as HTMLButtonElement
const notice = () => find('.toast span')?.textContent
const onPage = (selector: string) =>
	document.querySelector(selector) as HTMLElement

const options = {
	bubbles: true,
	cancelable: true,
	composed: true,
}

const press = (node: Element | null | undefined) =>
	node?.dispatchEvent(new MouseEvent('click', options))

function key(name: string, change: KeyboardEventInit = {}, target?: Element) {
	const event = new KeyboardEvent('keydown', {
		...options,
		code: name,
		key: name,
		...change,
	})
	const from = target ?? document.activeElement ?? document.body
	;(from === hostOf() ? (shadow().activeElement ?? from) : from).dispatchEvent(
		event,
	)

	return event
}

const shortcut = (change: KeyboardEventInit = {}) =>
	key(
		'®',
		{
			altKey: true,
			code: 'KeyR',
			...change,
		},
		document.body,
	)

const pointer = (type: string, x: number, y: number, target = document.body) =>
	target.dispatchEvent(
		new MouseEvent(type, {
			...options,
			clientX: x,
			clientY: y,
		}),
	)

function write(
	field: HTMLTextAreaElement | HTMLInputElement | null,
	text: string,
) {
	if (field) {
		field.value = text
		field.dispatchEvent(new InputEvent('input', options))
	}
}

const until = (check: () => void) => vi.waitFor(check)
const settle = (milliseconds = 0) => vi.advanceTimersByTimeAsync(milliseconds)

/** Loads the bar as the gate does, and waits for what it reads first. */
async function start(gate = '') {
	document.head.innerHTML = gate
	vi.resetModules()
	await import('./client.js')
	await until(() => expect(onDiskChange).toHaveBeenCalled())
	await settle()
}

const clickOn = (x: number, y: number) => {
	pointer('pointerdown', x, y)
	pointer('pointerup', x, y)
}

const field = () => find<HTMLTextAreaElement>('.composer textarea')
const outlines = () => all('.outline')
const openList = async () => {
	press(button('List'))
	await until(() => expect(find('.list')).not.toBeNull())
}
const inCard = (number: number, name: string) =>
	find(`[data-key="${name}:${ROUND}/00${number}"]`)

describe('the bar', () => {
	it('says the counts of the project, at the position it asks for', async () => {
		marks = [
			markOn(1, 'Save'),
			markOn(2, 'Send', {
				status: 'resolved',
			}),
		]
		await start(
			'<script data-react-reviewer-gate data-app="shop" data-position="top-left"></script>',
		)

		expect(api.page).toHaveBeenCalledWith('shop', '/')
		expect(find('.count')?.textContent).toBe('1 mark · 1 to check')
		expect(find('.bar')?.style.left).toBe('8px')
		expect(find('.bar')?.style.top).toBe('8px')
		expect(hostOf().dataset.theme).toBe('light')
	})

	it('comes once, even when it is loaded twice', async () => {
		await start()
		vi.resetModules()
		await import('./client.js')

		expect(document.querySelectorAll('[data-react-reviewer]')).toHaveLength(1)
	})

	it('folds with the numbers on the page, and remembers it', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		expect(all('.marker')).toHaveLength(1)
		button('Fold the bar').focus()
		press(button('Fold the bar'))

		expect(find('.bar')?.classList.contains('folded')).toBe(true)
		expect(all('.marker')).toHaveLength(0)
		expect(
			JSON.parse(localStorage.getItem('react-reviewer:place') ?? '{}').folded,
		).toBe(true)
		// By keyboard, one stays on the bar.
		expect(shadow().activeElement).toBe(button('Open the review bar'))
		press(button('Open the review bar'))
		expect(all('.marker')).toHaveLength(1)
	})

	it('moves to another position by its menu', async () => {
		await start()
		button('Move the bar').focus()
		press(button('Move the bar'))
		expect(find('[role="menu"]')).not.toBeNull()
		expect(shadow().activeElement?.textContent).toBe('Bottom')
		press(button('Top right'))

		expect(find('[role="menu"]')).toBeNull()
		expect(find('.bar')?.style.left).toBe('792px')
		expect(find('.bar')?.style.top).toBe('8px')
		expect(shadow().activeElement).toBe(button('Move the bar'))
	})

	it('closes the menu by its button and by a press on the page', async () => {
		await start()
		press(button('Move the bar'))
		press(button('Move the bar'))
		expect(find('[role="menu"]')).toBeNull()

		press(button('Move the bar'))
		pointer('pointerdown', 5, 5)
		expect(find('[role="menu"]')).toBeNull()
	})

	it('closes the round, and says what to do next', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		press(button('Done'))
		await until(() =>
			expect(notice()).toBe(
				'Round closed with 1 mark. Tell your agent it is ready.',
			),
		)
		// This one waits for someone to read it.
		await settle(10_000)
		expect(notice()).toBeDefined()
		press(button('Close this message'))
		expect(notice()).toBeUndefined()
	})

	it('says what went wrong with the server', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		api.finish.mockRejectedValueOnce(new Error('Nothing to close.'))
		press(button('Done'))

		await until(() => expect(notice()).toBe('Nothing to close.'))
	})
})

describe('marking', () => {
	const armed = () => find('.hint') !== null

	it('outlines what is under the pointer, and marks it with a screenshot', async () => {
		await start()
		press(button('Review'))
		expect(armed()).toBe(true)
		expect(document.adoptedStyleSheets).toHaveLength(1)

		pointer('pointermove', 110, 110)
		expect(outlines()[0]?.textContent).toBe('Button “Save”')
		expect(outlines()[0]?.style.left).toBe('97px')
		clickOn(110, 110)
		expect(find('.composer h2')?.textContent).toBe('Button “Save”')
		expect(shadow().activeElement).toBe(field())
		expect(find('.bar')).toBeNull()
		expect(document.adoptedStyleSheets).toHaveLength(0)

		write(field(), 'Should be blue')
		await settle(40)
		press(button('Save'))
		await until(() => expect(notice()).toBe('Mark 9 saved.'))
		expect(api.create).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				app: 'app',
				comment: 'Should be blue',
				mark: expect.objectContaining({
					click_in_element: {
						x: 10,
						y: 10,
					},
					mode: 'element',
				}),
				scope: {
					type: 'here',
				},
			}),
			{
				crop: 'image 128x68',
				screen: 'image 1200x800',
			},
		)
		// The next mark is a press away.
		expect(armed()).toBe(true)
		expect(sessionStorage.getItem('react-reviewer:draft')).toBeNull()

		await settle(5000)
		expect(notice()).toBeUndefined()
	})

	it('drags an area, unless it is too small to be one', async () => {
		await start()
		shortcut()
		pointer('pointerdown', 90, 90)
		pointer('pointermove', 92, 91)
		expect(outlines()).toHaveLength(0)
		pointer('pointermove', 200, 92)
		expect(outlines()[0]?.classList.contains('area')).toBe(true)
		pointer('pointerup', 200, 92)
		expect(find('.composer')).toBeNull()

		pointer('pointerdown', 200, 130)
		pointer('pointermove', 90, 90)
		pointer('pointerup', 90, 90)
		expect(find('.composer h2')?.textContent).toBe('Area with “Save”')
		write(field(), 'All of this')
		press(button('Save'))
		await until(() => expect(api.create).toHaveBeenCalledOnce())
		expect(api.create.mock.calls[0]?.[0].mark).toMatchObject({
			in_viewport: {
				height: 40,
				width: 110,
				x: 90,
				y: 90,
			},
			mode: 'area',
		})
	})

	it('a drag the browser cancels, or another button, marks nothing', async () => {
		await start()
		shortcut()
		pointer('pointerdown', 90, 90)
		pointer('pointermove', 200, 130)
		pointer('pointercancel', 200, 130)
		expect(outlines()).toHaveLength(0)
		pointer('pointerup', 200, 130)
		document.body.dispatchEvent(
			new MouseEvent('pointerdown', {
				...options,
				button: 2,
			}),
		)
		pointer('pointerup', 110, 110)

		expect(find('.composer')).toBeNull()
		expect(armed()).toBe(true)
	})

	it('goes by keyboard: from control to control, out, in, and chooses', async () => {
		onPage('#save').innerHTML = '<b>Save</b>'
		await start()
		shortcut()
		const label = () => outlines()[0]?.textContent
		key('Tab')
		expect(label()).toBe('Heading “Orders”')
		key('Tab')
		expect(label()).toBe('Button “Save”')
		key('Tab')
		expect(label()).toBe('Button “Send”')
		key('Tab', {
			shiftKey: true,
		})
		expect(label()).toBe('Button “Save”')
		key('ArrowDown')
		expect(label()).toBe('“Save”')
		key('ArrowDown')
		expect(label()).toBe('“Save”')
		key('ArrowUp')
		key('ArrowUp')
		expect(label()).toBe('“Orders Save Send”')
		key('ArrowUp')
		expect(label()).toBe('“Orders Save Send”')
		key('Tab', {
			shiftKey: true,
		})
		expect(label()).toBe('Button “Send”')
		key('Enter')

		expect(find('.composer h2')?.textContent).toBe('Button “Send”')
	})

	it('scrolls to what Tab reaches out of sight', async () => {
		onPage('h1').setAttribute('data-rect', '0 5000 1200 50')
		await start()
		shortcut()
		key('Tab')

		expect(onPage('h1').scrollIntoView).toHaveBeenCalledWith({
			block: 'center',
		})
	})

	it('marks the whole page, with no outline and no crop', async () => {
		await start()
		shortcut()
		key('p')
		expect(find('.composer h2')?.textContent).toBe('Whole page')
		expect(outlines()).toHaveLength(0)
		write(field(), 'Too crowded')
		press(button('Save'))
		await until(() => expect(api.create).toHaveBeenCalledOnce())

		expect(api.create.mock.calls[0]?.[1]).toEqual({
			crop: null,
			screen: 'image 1200x800',
		})
	})

	it('writes a note about the product, without a screenshot', async () => {
		await start()
		press(button('Note'))
		expect(find('.composer h2')?.textContent).toBe('General note')
		write(field(), 'Dates are day first')
		press(button('Save'))
		await until(() => expect(notice()).toBe('Mark 9 saved.'))

		expect(takePrint).not.toHaveBeenCalled()
		expect(api.create.mock.calls[0]?.[0].scope).toEqual({
			type: 'general',
		})
		// It was not marking before: it does not start now.
		expect(armed()).toBe(false)
	})

	it('N writes a note, L opens the list, Escape and the shortcut leave', async () => {
		await start()
		shortcut()
		key('n')
		expect(find('.composer h2')?.textContent).toBe('General note')
		press(button('Cancel'))
		expect(find('.composer')).toBeNull()

		shortcut()
		key('l')
		expect(armed()).toBe(false)
		await until(() => expect(find('.list')).not.toBeNull())

		shortcut()
		expect(find('.list')).toBeNull()
		key('Escape')
		expect(armed()).toBe(false)
		shortcut()
		shortcut({
			repeat: true,
		})
		expect(armed()).toBe(true)
		shortcut()
		expect(armed()).toBe(false)
		shortcut({
			ctrlKey: true,
		})
		expect(armed()).toBe(false)
	})

	it('keeps the mark when the page could not be drawn', async () => {
		takePrint.mockRejectedValue(new Error('Tainted'))
		await start()
		shortcut()
		clickOn(110, 110)
		write(field(), 'Should be blue')
		press(button('Save'))
		await until(() =>
			expect(notice()).toBe(
				'Mark 9 saved without a screenshot: the browser did not let the page be drawn.',
			),
		)

		expect(api.create.mock.calls[0]?.[1]).toEqual({
			crop: null,
			screen: null,
		})
	})

	it('keeps what was written when the server refuses it', async () => {
		api.create.mockRejectedValueOnce(new Error('The folder is locked.'))
		await start()
		shortcut()
		clickOn(110, 110)
		write(field(), 'Should be blue')
		press(button('Save'))
		await until(() =>
			expect(find('.composer .error')?.textContent).toBe(
				'The folder is locked.',
			),
		)
		expect(field()?.value).toBe('Should be blue')

		press(button('Save'))
		await until(() => expect(notice()).toBe('Mark 9 saved.'))
	})

	it('while the box is open the page is frozen, and Escape goes back to it', async () => {
		const pressed = vi.fn()
		onPage('#send').addEventListener('click', pressed)
		await start()
		shortcut()
		clickOn(110, 110)
		press(onPage('#send'))
		expect(pressed).not.toHaveBeenCalled()
		;(shadow().activeElement as HTMLElement).blur()
		key('Escape', {}, document.body)

		expect(shadow().activeElement).toBe(field())
	})

	it('gives the focus back to where it was on the page', async () => {
		await start()
		onPage('#send').focus()
		shortcut()
		clickOn(110, 110)
		expect(document.activeElement).toBe(hostOf())
		press(button('Cancel'))

		expect(document.activeElement).toBe(onPage('#send'))
	})
})

describe('the numbers on the page', () => {
	it('sit on what was marked, while it is there and nothing covers it', async () => {
		marks = [
			markOn(1, 'Save'),
			markOn(2, 'Send', {
				status: 'resolved',
			}),
			markOn(3, 'Gone', NOWHERE),
		]
		await start()
		const [first, second, ...others] = all('.marker')

		expect(others).toEqual([])
		expect(first?.textContent).toBe('1')
		expect(first?.style.left).toBe('88px')
		expect(first?.style.top).toBe('88px')
		expect(second?.classList.contains('resolved')).toBe(true)

		onPage('#save').remove()
		await settle(300)
		await settle(100)
		expect(all('.marker').map(({ textContent }) => textContent)).toEqual([
			'2',
		])
	})

	it('follow the page as it scrolls and changes size', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		onPage('#save').setAttribute('data-rect', '100 60 80 20')
		window.dispatchEvent(new Event('scroll'))
		window.dispatchEvent(new Event('scroll'))
		await until(() => expect(find('.marker')?.style.top).toBe('48px'))

		vi.stubGlobal('innerWidth', 800)
		window.dispatchEvent(new Event('resize'))
		expect(find('.bar')?.style.left).toBe('200px')
	})

	it('an open one opens the mark to edit', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		press(find('.marker'))
		await until(() => expect(field()?.value).toBe('Comment 1'))
		expect(outlines()).toHaveLength(1)
		write(field(), 'Should be green')
		press(button('Save'))
		await until(() => expect(notice()).toBe('Mark 1 saved.'))

		expect(api.change).toHaveBeenCalledExactlyOnceWith(ROUND, '001', {
			action: 'edit',
			comment: 'Should be green',
			scope: {
				type: 'here',
			},
		})
	})

	it('an open one can be deleted from there', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		press(find('.marker'))
		await until(() => expect(field()).not.toBeNull())
		press(button('Delete'))
		await until(() => expect(notice()).toBe('Mark 1 deleted.'))
		await settle()

		expect(all('.marker')).toHaveLength(0)
		expect(find('.composer')).toBeNull()
	})

	it('says when the mark was deleted meanwhile', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		marks = []
		press(find('.marker'))

		await until(() => expect(notice()).toBe('This mark was deleted.'))
		expect(find('.composer')).toBeNull()
	})

	it('a resolved one opens the check alone, and closes back to the page', async () => {
		marks = [
			markOn(1, 'Save', {
				resolution: {
					screens: [],
					summary: 'It is blue now.',
				},
				status: 'resolved',
			}),
		]
		await start()
		press(find('.marker'))
		await until(() => expect(find('.viewer')).not.toBeNull())
		expect(button('List').getAttribute('aria-expanded')).toBe('false')
		press(find('.viewer [data-key="close"]'))
		expect(find('.viewer')).toBeNull()
		expect(find('.list')).toBeNull()

		press(find('.marker'))
		await until(() => expect(find('.viewer')).not.toBeNull())
		press(find('[data-key="approve"]'))
		await until(() => expect(notice()).toBe('Mark 1 approved.'))
		expect(api.change).toHaveBeenCalledExactlyOnceWith(ROUND, '001', {
			action: 'approve',
		})
	})
})

describe('the list', () => {
	const shown = () => all('.card').map((card) => card.dataset.entry?.slice(-1))
	const reads = () =>
		JSON.parse(sessionStorage.getItem('react-reviewer:list') ?? '{}')

	it('opens on what there is to do, and keeps the filter chosen', async () => {
		marks = [
			markOn(1, 'Save'),
			markOn(2, 'Send', {
				status: 'resolved',
			}),
		]
		await start()
		await openList()
		expect(shown()).toEqual([
			'2',
		])
		expect(shadow().activeElement).toBe(find('.list'))

		press(find('[data-key="filter:open"]'))
		expect(shown()).toEqual([
			'1',
		])
		press(button('List'))
		expect(find('.list')).toBeNull()
		expect(reads()).toMatchObject({
			filter: 'open',
			open: false,
		})

		await openList()
		expect(shown()).toEqual([
			'1',
		])
	})

	it('searches as someone types, and cleans the field with the search', async () => {
		marks = [
			markOn(1, 'Save'),
			markOn(2, 'Send'),
		]
		await start()
		await openList()
		const search = find<HTMLInputElement>('.search input')
		write(search, 'Comment 2')
		expect(shown()).toEqual([
			'2',
		])
		write(search, 'nothing')
		press(button('Clear the search'))

		expect(search?.value).toBe('')
		expect(shown()).toHaveLength(2)
	})

	it('opens a card, replies to the agent, and forgets the text it sent', async () => {
		marks = [
			markOn(1, 'Save', {
				messages: [
					{
						author: 'agent',
						text: 'Which blue?',
					},
				],
			}),
		]
		await start()
		await openList()
		press(button('Reply'))
		await settle()
		expect(api.change).not.toHaveBeenCalled()

		write(find<HTMLTextAreaElement>('.card textarea'), ' The one of the logo ')
		expect(reads().texts).toEqual({
			[`reply:${ROUND}/001`]: ' The one of the logo ',
		})
		press(button('Reply'))
		await until(() => expect(notice()).toBe('Reply to mark 1 saved.'))
		expect(api.change).toHaveBeenCalledExactlyOnceWith(ROUND, '001', {
			action: 'reply',
			comment: 'The one of the logo',
		})
		expect(reads().texts).toEqual({})
		await until(() => expect(find('.card.open')).toBeNull())

		press(inCard(1, 'toggle'))
		expect(find('.card.open')?.textContent).toContain('The one of the logo')
		press(inCard(1, 'toggle'))
		expect(find('.card.open')).toBeNull()
	})

	it('deletes a mark only when asked twice', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		await openList()
		press(inCard(1, 'delete'))
		expect(find('.sure')).not.toBeNull()
		press(inCard(1, 'keep'))
		expect(find('.sure')).toBeNull()
		expect(api.remove).not.toHaveBeenCalled()

		press(inCard(1, 'delete'))
		press(inCard(1, 'delete'))
		await until(() => expect(notice()).toBe('Mark 1 deleted.'))
		expect(api.remove).toHaveBeenCalledExactlyOnceWith(ROUND, '001')
		await until(() => expect(shown()).toEqual([]))
	})

	it('edits a mark from its card', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		await openList()
		press(inCard(1, 'edit'))

		await until(() => expect(field()?.value).toBe('Comment 1'))
		expect(find('.list')).toBeNull()
	})

	it('goes to the place of a mark on this page, and shows it for a while', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		await openList()
		press(inCard(1, 'jump'))
		await until(() => expect(find('.outline.pulse')).not.toBeNull())
		expect(find('.card.focused')?.dataset.entry).toBe(`${ROUND}/001`)

		await settle(3600)
		expect(find('.outline.pulse')).toBeNull()
		expect(find('.list')).not.toBeNull()
	})

	it('gives the whole window to the page where it is narrow', async () => {
		vi.stubGlobal('innerWidth', 600)
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		await openList()
		press(inCard(1, 'jump'))
		await until(() => expect(find('.outline.pulse')).not.toBeNull())

		expect(find('.list')).toBeNull()
	})

	it('says when the place of a mark is gone', async () => {
		marks = [
			markOn(1, 'Gone', NOWHERE),
		]
		await start()
		await openList()
		press(inCard(1, 'jump'))
		await settle()
		await settle(11_000)

		await until(() =>
			expect(find('.card.focused .error')?.textContent).toMatch(
				/^This place is not on the screen now/u,
			),
		)
	})

	it('checks a resolved mark over it, and reopens with a reason', async () => {
		marks = [
			markOn(1, 'Save', {
				resolution: {
					screens: [],
					summary: 'It is blue now.',
				},
				status: 'resolved',
			}),
		]
		await start()
		await openList()
		press(inCard(1, 'compare'))
		await until(() => expect(find('.viewer')).not.toBeNull())
		press(find('.veil'))
		expect(find('.viewer')).toBeNull()
		expect(shadow().activeElement).toBe(find('.list'))

		press(inCard(1, 'compare'))
		await until(() => expect(find('.viewer')).not.toBeNull())
		const reason = find<HTMLTextAreaElement>('.viewer textarea')
		write(reason, 'Not on hover')

		// The disk changes while someone writes: the text stays.
		conflicts = [
			'cases/order.json',
		]
		onDiskChange.mock.calls[0]?.[0]()
		await until(() => expect(notice()).toMatch(/has a merge conflict/u))
		expect(find('.viewer textarea')).toBe(reason)

		press(button('Reopen'))
		await until(() => expect(notice()).toBe('Mark 1 reopened.'))
		expect(api.change).toHaveBeenCalledExactlyOnceWith(ROUND, '001', {
			action: 'reopen',
			comment: 'Not on hover',
		})
		expect(find('.viewer')).toBeNull()
		expect(find('.list')).not.toBeNull()
	})

	it('closes by Escape: in it, on the page, but not for a dialog of the page', async () => {
		await start()
		await openList()
		key('Escape')
		expect(find('.list')).toBeNull()

		await openList()
		key('Escape', {}, onPage('#save'))
		expect(find('.list')).toBeNull()

		await openList()
		onPage('main').insertAdjacentHTML(
			'beforeend',
			'<div role="dialog"><button id="inside">OK</button></div>',
		)
		key('Escape', {}, onPage('#inside'))
		expect(find('.list')).not.toBeNull()
		key('Escape', {}, document.body)
		expect(find('.list')).not.toBeNull()
		key('Escape', {}, button('List'))
		expect(find('.list')).toBeNull()
	})

	it('closes with a press of a person on the page, not one of a script', async () => {
		await start()
		await openList()
		press(onPage('#save'))
		expect(find('.list')).not.toBeNull()

		// Only the browser makes an event that is trusted.
		for (const [type, listener] of listen.mock.calls) {
			if (type === 'click' && typeof listener === 'function') {
				listener.call(window, {
					composedPath: () => [],
					isTrusted: true,
					stopImmediatePropagation: () => {},
					target: onPage('#save'),
					type,
				} as unknown as Event)
			}
		}

		expect(find('.list')).toBeNull()
	})

	it('goes to the side the bar is on, and to the other when it would hide a dialog', async () => {
		await start(
			'<script data-react-reviewer-gate data-position="top-left"></script>',
		)
		await openList()
		const list = find('.list') as HTMLElement
		expect(list.classList.contains('left')).toBe(true)
		expect(list.style.top).toBe('56px')

		list.setAttribute('data-rect', '8 56 360 600')
		onPage('main').insertAdjacentHTML(
			'beforeend',
			'<div role="dialog" data-rect="0 100 300 300"></div>',
		)
		await settle(300)
		expect(list.classList.contains('left')).toBe(false)
	})

	it('a message goes beside it, not over it', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		await openList()
		find('.list')?.setAttribute('data-rect', '500 100 360 600')
		press(button('Done'))
		await until(() => expect(notice()).toMatch(/^Round closed/u))

		expect(find('.toast')?.style.left).toBe('292px')
	})
})

describe('the cases', () => {
	const name = (value: string) => `[data-key="${value}"]`
	const open = async () => {
		press(button('Test cases'))
		await until(() => expect(find('.cases')).not.toBeNull())
	}
	const memory = () =>
		JSON.parse(sessionStorage.getItem('react-reviewer:cases') ?? 'null')

	beforeEach(() => {
		cases = [
			caseOf('paid'),
			caseOf('late'),
		]
	})

	it('are answered one at a time, and the count follows', async () => {
		await start()
		await open()
		expect(find('.cases header')?.textContent).toContain('2 waiting')
		press(find(name('right:case:order.json/paid')))
		// A second press while the first is on its way does nothing.
		press(find(name('right:case:order.json/late')))
		await until(() =>
			expect(find('.cases header')?.textContent).toContain('1 waiting'),
		)

		expect(api.answerCase).toHaveBeenCalledExactlyOnceWith(FILE, 'paid', {
			answer: 'right',
			given: 'Given paid',
			then: 'It works',
		})
	})

	it('what is wrong survives closing the panel, until it is saved', async () => {
		await start()
		await open()
		press(find(name('wrong:case:order.json/paid')))
		const text = () => find<HTMLTextAreaElement>('.cases textarea')
		expect(shadow().activeElement).toBe(text())
		write(text(), 'Only for 90 days')
		expect(memory().writing.text).toBe('Only for 90 days')

		press(button('Test cases'))
		expect(find('.cases')).toBeNull()
		expect(memory()).toBeNull()
		await open()
		expect(text()?.value).toBe('Only for 90 days')

		press(button('Save'))
		await until(() => expect(text()).toBeNull())
		expect(api.answerCase).toHaveBeenCalledExactlyOnceWith(
			FILE,
			'paid',
			expect.objectContaining({
				answer: 'wrong',
				comment: 'Only for 90 days',
			}),
		)
		expect(shadow().activeElement).toBe(
			find(name('wrong:case:order.json/paid')),
		)
	})

	it('a missing one is added to this screen, and one added is deleted', async () => {
		cases = [
			...cases,
			caseOf('empty', {
				author: 'person',
				then: '',
			}),
		]
		await start()
		await open()
		press(find(name('add')))
		write(find<HTMLTextAreaElement>('.cases textarea'), 'The list is empty')
		press(find(name('save:text:add')))
		await until(() => expect(find('.cases textarea')).toBeNull())
		expect(api.addCase).toHaveBeenCalledExactlyOnceWith(FILE, {
			path: '/',
			text: 'The list is empty',
		})

		press(find(name('delete:case:order.json/empty')))
		press(find(name('delete:case:order.json/empty')))
		await until(() =>
			expect(find(name('delete:case:order.json/empty'))).toBeNull(),
		)
		expect(api.removeCase).toHaveBeenCalledExactlyOnceWith(FILE, 'empty')
	})

	it('says why an answer was refused, and can be answered again', async () => {
		api.answerCase.mockRejectedValueOnce(new Error('The text changed.'))
		await start()
		await open()
		press(find(name('right:case:order.json/paid')))
		await until(() => expect(notice()).toBe('The text changed.'))
		press(find(name('right:case:order.json/paid')))

		await until(() => expect(api.answerCase).toHaveBeenCalledTimes(2))
	})

	it('goes to the address of one, and says when it is this page', async () => {
		cases = [
			caseOf('paid', {
				open: '/',
			}),
		]
		await start('<script data-react-reviewer-gate data-app="shop"></script>')
		await open()
		press(find(name('open:case:order.json/paid')))

		expect(notice()).toBe('You are already there.')
		expect(find('.case.focused')).not.toBeNull()
		expect(memory().focused).toBe('case:order.json/paid')
	})

	it('comes back after a reload, with the rule someone went to', async () => {
		cases = [
			caseOf('paid'),
			{
				...caseOf('loading', {
					kind: 'default',
				}),
				on_screen: false,
			},
		]
		sessionStorage.setItem('react-reviewer:jump', 'case:order.json/loading')
		await start()
		await until(() => expect(find('.case.focused')).not.toBeNull())

		expect(find('.case.focused .given')?.textContent).toBe('Given loading')
		expect(find(name('scope:project'))?.getAttribute('aria-pressed')).toBe(
			'true',
		)
		expect(sessionStorage.getItem('react-reviewer:jump')).toBeNull()
	})

	it('open before a reload, are open after it', async () => {
		sessionStorage.setItem(
			'react-reviewer:cases',
			JSON.stringify({
				writing: {
					key: 'case:order.json/late',
					text: 'Half',
				},
			}),
		)
		await start()

		await until(() =>
			expect(find<HTMLTextAreaElement>('.cases textarea')?.value).toBe('Half'),
		)
	})
})

describe('after a reload', () => {
	const jumpTo = (id: string) =>
		sessionStorage.setItem('react-reviewer:jump', `${ROUND}/${id}`)

	it('arrives at the mark that asked for it, with the list open', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		jumpTo('001')
		await start()
		await until(() => expect(find('.outline.pulse')).not.toBeNull())

		expect(find('.card.focused')?.dataset.entry).toBe(`${ROUND}/001`)
		expect(sessionStorage.getItem('react-reviewer:jump')).toBeNull()
	})

	it('opens the list when the mark is not there anymore', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		jumpTo('005')
		await start()
		await until(() => expect(find('.list')).not.toBeNull())

		expect(find('.outline')).toBeNull()
		expect(sessionStorage.getItem('react-reviewer:jump')).toBeNull()
	})

	it('in a narrow window, opens the list only when the place is gone', async () => {
		vi.stubGlobal('innerWidth', 600)
		marks = [
			markOn(1, 'Gone', NOWHERE),
		]
		jumpTo('001')
		await start()
		await settle(1000)
		expect(find('.list')).toBeNull()
		await settle(10_000)

		await until(() => expect(find('.card.focused .error')).not.toBeNull())
	})

	it('the list left open is open again', async () => {
		sessionStorage.setItem(
			'react-reviewer:list',
			JSON.stringify({
				open: true,
				scroll: 120,
			}),
		)
		await start()
		await until(() => expect(find('.list')).not.toBeNull())

		expect(find('.list .scroll')?.scrollTop).toBe(120)
	})

	describe('with a comment being written', () => {
		const draftOf = (name: string) => {
			const { element, mark } = markOn(1, name, name === 'Late' ? NOWHERE : {})

			sessionStorage.setItem(
				'react-reviewer:draft',
				JSON.stringify({
					comment: 'Half a thought',
					editing: null,
					mark: {
						...markOf(1),
						element,
						mark,
					},
					printRatio: 1,
					scope: {
						type: 'here',
					},
				}),
			)
		}

		it('brings the text and its screenshot back', async () => {
			draftOf('Save')
			sessionStorage.setItem('react-reviewer:draft-print', 'data:image/png')
			vi.stubGlobal(
				'Image',
				class {
					decode = async () => {}
					naturalHeight = 700
					naturalWidth = 1000
					src = ''
				},
			)
			await start()
			expect(field()?.value).toBe('Half a thought')
			expect(outlines()).toHaveLength(1)
			press(button('Save'))
			await until(() => expect(api.create).toHaveBeenCalledOnce())

			expect(takePrint).not.toHaveBeenCalled()
			expect(api.create.mock.calls[0]?.[1].screen).toBe('image 1000x700')
		})

		it('finds the place once the app draws it, without losing what was typed', async () => {
			draftOf('Late')
			await start()
			expect(outlines()).toHaveLength(0)
			write(field(), 'Half a thought, and more')
			onPage('main').insertAdjacentHTML(
				'beforeend',
				'<button id="late" data-rect="500 100 80 20">Late</button>',
			)
			await settle(400)

			expect(outlines()).toHaveLength(1)
			expect(field()?.value).toBe('Half a thought, and more')
		})

		it('stops looking when it is cancelled', async () => {
			draftOf('Late')
			await start()
			press(button('Cancel'))
			onPage('main').insertAdjacentHTML(
				'beforeend',
				'<button id="late" data-rect="500 100 80 20">Late</button>',
			)
			await settle(1000)

			expect(find('.composer')).toBeNull()
		})
	})
})

describe('following the project', () => {
	it('reads again when the app goes to another page', async () => {
		marks = [
			markOn(1, 'Save'),
		]
		await start()
		window.history.pushState(null, '', '/customers')
		marks = []
		onPage('h1').textContent = 'Customers'
		await settle(300)
		await settle(300)

		expect(api.page).toHaveBeenLastCalledWith('app', '/customers')
		expect(all('.marker')).toHaveLength(0)
	})

	it('leaves out an answer for the page the app already left', async () => {
		await start()
		let answer: (state: PageState) => void = () => {}
		api.page.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					answer = resolve
				}),
		)
		onDiskChange.mock.calls[0]?.[0]()
		window.history.pushState(null, '', '/customers')
		answer({
			...pageState(),
			open: 40,
		})
		await settle()

		expect(find('.count')?.textContent).toBe('No marks')
	})

	it('says once when a file has a conflict, and when it is solved', async () => {
		await start()
		const changed = () => onDiskChange.mock.calls[0]?.[0]()
		conflicts = [
			`${ROUND}/001.json`,
		]
		changed()
		await until(() =>
			expect(notice()).toMatch(/001\.json has a merge conflict/u),
		)
		conflicts = []
		changed()

		await until(() => expect(notice()).toBe('The merge conflict is solved.'))
	})

	it('reads again when the window gets the focus back', async () => {
		await start()
		marks = [
			markOn(1, 'Save'),
		]
		// Here `window` is not the object jsdom gives as the target.
		window.dispatchEvent(
			Object.defineProperty(new FocusEvent('focus'), 'target', {
				value: window,
			}),
		)

		await until(() => expect(find('.count')?.textContent).toBe('1 mark'))
	})
})

describe('in the Design', () => {
	const APP = 'http://shop.localhost:5173'
	const hear = (
		say: string,
		source: MessageEventSource | null,
		change: object = {},
	) =>
		window.dispatchEvent(
			new MessageEvent('message', {
				data: {
					say,
					type: 'react-reviewer:design',
					...change,
				},
				origin: APP,
				source,
			}),
		)

	it('the page gives its place to the bar of the app, and takes it back', async () => {
		onPage('main').insertAdjacentHTML(
			'beforeend',
			'<iframe data-react-reviewer-frame="{}"></iframe>',
		)
		const frame = onPage('iframe') as HTMLIFrameElement
		const post = vi
			.spyOn(frame.contentWindow as Window, 'postMessage')
			.mockImplementation(() => {})
		await start()
		hear('ask', frame.contentWindow)
		hear('ready', frame.contentWindow)
		expect(hostOf().style.display).toBe('none')

		// The shortcut pressed on this side marks on the other.
		shortcut()
		expect(post.mock.calls.at(-1)?.[0]).toMatchObject({
			say: 'arm',
		})
		expect(find('.hint')).toBeNull()

		hear('page', frame.contentWindow)
		await settle()
		expect(hostOf().style.display).toBe('')
		press(button('App'))
		expect(hostOf().style.display).toBe('none')
	})

	it('the app shows its bar while the page around lets it', async () => {
		const around = document.body.appendChild(document.createElement('iframe'))
			.contentWindow as Window
		const post = vi.spyOn(around, 'postMessage').mockImplementation(() => {})
		const said = () =>
			post.mock.calls.map(
				([word]) =>
					(
						word as unknown as {
							say: string
						}
					).say,
			)
		vi.stubGlobal('parent', around)
		await start()
		hear('state', around, {
			design: {
				scenarios: {},
				url: 'http://blueprint.localhost/design',
			},
			shown: true,
		})
		expect(said()).toEqual([
			'ask',
			'ready',
		])
		press(button('App'))
		expect(said()).toHaveLength(2)
		press(button('Design page'))
		expect(said().at(-1)).toBe('page')

		hear('state', around, {
			shown: false,
		})
		expect(hostOf().style.display).toBe('none')
		shortcut()
		expect(said().at(-1)).toBe('arm')
		// Whoever starts to mark from the other side does it here.
		hear('arm', around)
		expect(hostOf().style.display).toBe('')
		expect(find('.hint')).not.toBeNull()
	})
})
