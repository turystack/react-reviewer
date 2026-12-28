// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ComponentMatch } from './components.js'
import { createComposer, keepTabInside } from './composer.js'
import { handlersOf } from './dom.js'
import type { Draft } from './draft.js'

const RECT = {
	height: 20,
	width: 100,
	x: 0,
	y: 0,
}

const mark = {
	app: 'shop',
	component_files: {},
	components: [
		'OrderRow',
		'OrderTable',
	],
	element: null,
	mark: {
		area_in_element: null,
		click_in_element: null,
		covers: [],
		in_document: RECT,
		in_viewport: RECT,
		mode: 'area',
	},
	page_title: 'Orders',
	screen: {
		height: 768,
		locale: 'en',
		pixel_ratio: 1,
		theme: 'light',
		width: 1024,
	},
	scroll: {
		containers: [],
		window: {
			x: 0,
			y: 0,
		},
	},
	url: 'http://shop.localhost/orders',
} satisfies Draft['mark']

const matchOf = (
	kind: string,
	name: string,
	total: number,
): ComponentMatch => ({
	file: null,
	kind,
	matches: () => ({
		total,
		visible:
			total > 0
				? [
						RECT,
					]
				: [],
	}),
	name,
})

const matches = [
	matchOf('Row', 'OrderRow', 3),
	matchOf('Table', 'OrderTable', 0),
	matchOf('Screen', 'OrderPage', 1),
	matchOf('Block', 'AppShell', 1),
]

beforeEach(() => {
	vi.stubGlobal('innerWidth', 1000)
	vi.stubGlobal('innerHeight', 800)
	// jsdom has no layout, and only what is drawn takes the focus from Tab.
	vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([
		new DOMRect(0, 0, 10, 10),
	] as unknown as DOMRectList)
})

afterEach(() => {
	document.body.innerHTML = ''
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

function open(change: Partial<Draft> = {}, found: ComponentMatch[] = matches) {
	const hooks = {
		onCancel: vi.fn(),
		onChange: vi.fn(),
		onDelete: vi.fn(),
		onMatches: vi.fn(),
		onSave: vi.fn(),
	}
	const composer = createComposer(
		{
			comment: '',
			editing: null,
			mark,
			printRatio: 1,
			scope: {
				type: 'here',
			},
			...change,
		},
		found,
		hooks,
	)
	const { node } = composer
	document.body.append(node)
	const field = node.querySelector('textarea') as HTMLTextAreaElement
	const button = (text: string) =>
		[
			...node.querySelectorAll('button'),
		].find(
			(item) =>
				item.textContent === text || item.getAttribute('aria-label') === text,
		) as HTMLButtonElement
	node.addEventListener('keydown', (event) =>
		handlersOf(node)?.keydown?.(event),
	)

	return {
		button,
		composer,
		field,
		hooks,
		node,
		press: (text: string) =>
			handlersOf(button(text))?.click?.(new MouseEvent('click')),
		type: (target: Element, key: string, options: KeyboardEventInit = {}) => {
			const event = new KeyboardEvent('keydown', {
				bubbles: true,
				cancelable: true,
				composed: true,
				key,
				...options,
			})
			target.dispatchEvent(event)

			return event
		},
		write: (text: string) => {
			field.value = text
			handlersOf(field)?.input?.(new InputEvent('input'))
		},
	}
}

describe('how far it reaches', () => {
	const choose = (input: HTMLInputElement | HTMLSelectElement) =>
		input.dispatchEvent(new Event('change'))
	const partsOf = (node: Element) => ({
		counter: node.querySelector('.small') as HTMLElement,
		nested: node.querySelector('.nested') as HTMLElement,
		picker: node.querySelector('select') as HTMLSelectElement,
		radios: node.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
	})

	it('offers the components up to the screen, not the structure of the app', () => {
		const { node } = open()

		expect(
			[
				...partsOf(node).picker.options,
			].map(({ textContent }) => textContent),
		).toEqual([
			'Row · OrderRow',
			'Table · OrderTable',
			'Screen · OrderPage',
		])
	})

	it('counts the equals of the component chosen, and outlines them', () => {
		const { composer, hooks, node } = open()
		const { counter, nested, picker, radios } = partsOf(node)
		expect(nested.classList.contains('hidden')).toBe(true)

		choose(radios[1] as HTMLInputElement)
		expect(nested.classList.contains('hidden')).toBe(false)
		expect(counter.textContent).toBe('3 on this screen, outlined')
		expect(hooks.onMatches).toHaveBeenLastCalledWith([
			RECT,
		])
		expect(composer.draft().scope).toEqual({
			component: 'OrderRow',
			matches_on_page: 3,
			type: 'component',
		})

		picker.value = 'OrderTable'
		choose(picker)
		expect(counter.textContent).toBe('None in sight on this screen')
		expect(composer.draft().scope).toMatchObject({
			component: 'OrderTable',
			matches_on_page: 0,
		})

		choose(radios[0] as HTMLInputElement)
		expect(nested.classList.contains('hidden')).toBe(true)
		expect(hooks.onMatches).toHaveBeenLastCalledWith([])
		expect(composer.draft().scope).toEqual({
			type: 'here',
		})
	})

	it('of a mark out of this screen, uses the names it kept, without a count', () => {
		const scope = {
			component: 'OrderTable',
			matches_on_page: 4,
			type: 'component' as const,
		}
		const { composer, hooks, node } = open(
			{
				scope,
			},
			[],
		)
		const { counter, nested, picker } = partsOf(node)
		expect(picker.value).toBe('OrderTable')
		expect(nested.classList.contains('hidden')).toBe(false)

		composer.refreshMatches()
		expect(counter.textContent).toBe(
			'The marked place is not on this screen, so there is nothing to count.',
		)
		expect(composer.draft().scope).toEqual(scope)
		expect(hooks.onChange).not.toHaveBeenCalled()
	})

	it('is only here when no component is known', () => {
		const { node } = open(
			{
				mark: {
					...mark,
					components: [],
				},
			},
			[],
		)

		expect(partsOf(node).radios).toHaveLength(1)
		expect(partsOf(node).picker).toBeNull()
	})
})

describe('saving', () => {
	it('Enter saves, unless it breaks the line, ends a word or presses a button', () => {
		const { button, field, hooks, type, write } = open()
		write('Should be blue')
		type(field, 'Enter', {
			shiftKey: true,
		})
		type(field, 'Enter', {
			isComposing: true,
		})
		type(button('Cancel'), 'Enter')
		expect(hooks.onSave).not.toHaveBeenCalled()

		expect(type(field, 'Enter').defaultPrevented).toBe(true)
		expect(hooks.onSave).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				comment: 'Should be blue',
			}),
		)
	})

	it('waits for the answer before it saves again', () => {
		const { button, composer, hooks, press, write } = open()
		write('Should be blue')
		composer.setBusy(true)
		expect(button('Saving…').disabled).toBe(true)
		press('Saving…')
		expect(hooks.onSave).not.toHaveBeenCalled()

		composer.setBusy(false)
		press('Save')
		expect(hooks.onSave).toHaveBeenCalledOnce()
	})

	it('shows what went wrong until someone types again', () => {
		const { composer, node, write } = open()
		const problem = node.querySelector('[role="alert"]') as HTMLElement
		expect(problem.classList.contains('hidden')).toBe(true)
		composer.setError('The dev server did not answer.')
		expect(problem.textContent).toBe('The dev server did not answer.')
		expect(problem.classList.contains('hidden')).toBe(false)

		write('Again')
		expect(problem.textContent).toBe('')
		expect(problem.classList.contains('hidden')).toBe(true)
	})
})

it('Escape leaves at once when nothing was written, and asks when something was', () => {
	const { field, hooks, type } = open()
	expect(type(field, 'Escape').defaultPrevented).toBe(true)
	expect(hooks.onCancel).toHaveBeenCalledOnce()

	const written = open()
	written.write('Half a thought')
	written.type(written.field, 'Escape')
	expect(written.hooks.onCancel).not.toHaveBeenCalled()
	expect(written.button('Discard')).toBeDefined()
	written.press('Close')
	expect(written.hooks.onCancel).toHaveBeenCalledOnce()
})

it('a saved mark says its number, and can be deleted', () => {
	const { composer, field, hooks, node, press } = open({
		comment: 'Should be blue',
		editing: {
			id: '007',
			number: 7,
			round: '2026-12-22-round-1',
		},
	})
	expect(node.getAttribute('aria-label')).toBe('Edit mark')
	expect(node.querySelector('.badge')?.textContent).toBe('7')
	press('Delete')
	expect(hooks.onDelete).toHaveBeenCalledOnce()

	composer.focus()
	expect(document.activeElement).toBe(field)
	expect(field.selectionStart).toBe('Should be blue'.length)
	expect(open().button('Delete')).toBeUndefined()
})

describe('its place', () => {
	const placeAt = (
		rect: Parameters<ReturnType<typeof createComposer>['place']>[0],
		width = 300,
		height = 200,
	) => {
		const { composer, node } = open()
		node.getBoundingClientRect = () => new DOMRect(0, 0, width, height)
		composer.place(rect)

		return [
			node.style.left,
			node.style.top,
		]
	}
	const rect = (x: number, y: number, width: number, height: number) => ({
		height,
		width,
		x,
		y,
	})

	it.each([
		[
			'in the middle, without a mark on the screen',
			null,
			[
				'350px',
				'300px',
			],
		],
		[
			'below the mark',
			rect(100, 100, 50, 20),
			[
				'100px',
				'132px',
			],
		],
		[
			'below, without leaving the window',
			rect(900, 100, 50, 20),
			[
				'692px',
				'132px',
			],
		],
		[
			'on the right, with no room below',
			rect(100, 500, 50, 250),
			[
				'162px',
				'500px',
			],
		],
		[
			'on the left, with no room on the right either',
			rect(600, 550, 350, 200),
			[
				'288px',
				'550px',
			],
		],
		[
			'above, with no room on the sides',
			rect(100, 500, 850, 250),
			[
				'100px',
				'288px',
			],
		],
		[
			'over the bottom of a mark that fills the screen',
			rect(0, 0, 1000, 800),
			[
				'8px',
				'592px',
			],
		],
	])('%s', (_, target, spot) => {
		expect(placeAt(target)).toEqual(spot)
	})

	it('keeps its start in sight in a window smaller than it', () => {
		expect(placeAt(null, 1200, 900)).toEqual([
			'8px',
			'8px',
		])
	})
})

describe('Tab', () => {
	it('goes around inside the box, both ways', () => {
		const { button, field, node, type } = open()
		const query = node.querySelectorAll.bind(node)
		// jsdom gives them by selector; a browser, in the order of the page.
		vi.spyOn(node, 'querySelectorAll').mockImplementation(
			(selector: string) =>
				[
					...query(selector),
				].sort((left, right) =>
					left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING
						? -1
						: 1,
				) as unknown as NodeListOf<Element>,
		)
		button('Close').focus()
		type(button('Close'), 'Tab', {
			shiftKey: true,
		})
		expect(document.activeElement).toBe(button('Save'))
		type(button('Save'), 'Tab')
		expect(document.activeElement).toBe(button('Close'))
		type(button('Close'), 'Tab')
		expect(document.activeElement).toBe(field)
	})

	it('is the only key it takes', () => {
		const { node } = open()
		const event = new KeyboardEvent('keydown', {
			cancelable: true,
			key: 'a',
		})
		keepTabInside(event, node)

		expect(event.defaultPrevented).toBe(false)
	})
})
