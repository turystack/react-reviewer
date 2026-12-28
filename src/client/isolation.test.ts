// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { element } from './dom.js'
import { createIsolation, type Isolation } from './isolation.js'

const page = {
	onFrozenKey: vi.fn(),
	onFrozenPointer: vi.fn(),
	onShortcut: vi.fn((_: KeyboardEvent) => false),
}
const click = vi.fn()
const input = vi.fn()
const keydown = vi.fn()

let host: HTMLElement
let button: HTMLButtonElement
let field: HTMLTextAreaElement
let loose: HTMLElement
let pageButton: HTMLButtonElement
let isolation: Isolation
/** What a listener of the page hears, as the ones that close a dialog. */
let heard: string[]
let aborter: AbortController

const TYPES = [
	'blur',
	'click',
	'focus',
	'focusin',
	'focusout',
	'input',
	'keydown',
	'keypress',
	'keyup',
	'mousedown',
	'mouseout',
	'pointercancel',
	'pointerdown',
	'pointermove',
	'pointerup',
	'touchmove',
	'wheel',
]

beforeEach(() => {
	document.body.innerHTML = '<button>Page</button>'
	pageButton = document.querySelector('button') as HTMLButtonElement
	host = document.createElement('div')
	const shadow = host.attachShadow({
		mode: 'open',
	})
	button = element(
		'button',
		{
			on: {
				click,
			},
		},
		element('span', {}, 'Bar'),
	)
	field = element('textarea', {
		on: {
			input,
			keydown,
		},
	})
	loose = element('p', {}, 'Text')
	shadow.append(button, field, loose)
	document.documentElement.append(host)
	isolation = createIsolation(host, page)
	heard = []
	aborter = new AbortController()

	for (const type of TYPES) {
		document.addEventListener(type, ({ type: name }) => heard.push(name), {
			capture: true,
			signal: aborter.signal,
		})
	}
})

afterEach(() => {
	isolation.destroy()
	aborter.abort()
	host.remove()
	document.body.innerHTML = ''
	vi.clearAllMocks()
	page.onShortcut.mockReturnValue(false)
})

const options = {
	bubbles: true,
	cancelable: true,
	composed: true,
}

function pointer(target: Element, type: string) {
	const event = new MouseEvent(type, options)
	target.dispatchEvent(event)

	return event
}

function key(
	target: Element,
	type: string,
	change: KeyboardEventInit = {
		code: 'KeyA',
		key: 'a',
	},
) {
	const event = new KeyboardEvent(type, {
		...options,
		...change,
	})
	target.dispatchEvent(event)

	return event
}

describe('on the bar', () => {
	it('a press goes to the closest one that handles it, and the page hears nothing', () => {
		const event = pointer(button.firstElementChild as Element, 'click')

		expect(click).toHaveBeenCalledExactlyOnceWith(event)
		pointer(loose, 'click')
		expect(click).toHaveBeenCalledOnce()
		expect(heard).toEqual([])
	})

	it('a button does not take the focus from the page, and a field does', () => {
		expect(pointer(button, 'mousedown').defaultPrevented).toBe(true)
		expect(pointer(field, 'mousedown').defaultPrevented).toBe(false)
		expect(heard).toEqual([])
	})

	it('what is typed goes to the field, and not to the page', () => {
		field.dispatchEvent(new InputEvent('input', options))
		field.dispatchEvent(new WheelEvent('wheel', options))
		key(field, 'keydown')
		key(field, 'keypress')
		key(field, 'keyup')

		expect(input).toHaveBeenCalledOnce()
		expect(keydown).toHaveBeenCalledOnce()
		expect(heard).toEqual([])
	})
})

describe('on the page', () => {
	it('everything passes while it is free', () => {
		expect(pointer(pageButton, 'pointerdown').defaultPrevented).toBe(false)
		pointer(pageButton, 'click')
		key(pageButton, 'keydown')
		key(pageButton, 'keyup')
		pageButton.dispatchEvent(new InputEvent('input', options))

		expect(heard).toEqual([
			'pointerdown',
			'click',
			'keydown',
			'keyup',
			'input',
		])
		expect(page.onFrozenPointer).not.toHaveBeenCalled()
		expect(page.onFrozenKey).not.toHaveBeenCalled()
	})

	it('frozen, it hears no pointer: the bar does', () => {
		isolation.setFrozen(true)

		expect(pointer(pageButton, 'pointerdown').defaultPrevented).toBe(true)
		pointer(pageButton, 'pointermove')
		pointer(pageButton, 'pointerup')
		pointer(pageButton, 'pointercancel')
		pointer(pageButton, 'click')
		pointer(pageButton, 'mouseout')
		expect(page.onFrozenPointer.mock.calls.map(([{ type }]) => type)).toEqual([
			'pointerdown',
			'pointermove',
			'pointerup',
			'pointercancel',
		])
		expect(heard).toEqual([])

		isolation.setFrozen(false)
		pointer(pageButton, 'click')
		expect(heard).toEqual([
			'click',
		])
	})

	it('frozen, it still scrolls by touch', () => {
		isolation.setFrozen(true)

		expect(pointer(pageButton, 'touchmove').defaultPrevented).toBe(false)
		expect(heard).toEqual([])
	})

	it('frozen, its keys go to the bar, but not the ones of the browser', () => {
		isolation.setFrozen(true)
		const reload = key(pageButton, 'keydown', {
			code: 'KeyR',
			key: 'r',
			metaKey: true,
		})
		expect(reload.defaultPrevented).toBe(false)
		expect(page.onFrozenKey).not.toHaveBeenCalled()

		const event = key(pageButton, 'keydown')
		expect(event.defaultPrevented).toBe(true)
		expect(page.onFrozenKey).toHaveBeenCalledExactlyOnceWith(event)
		key(pageButton, 'keypress', {
			code: 'KeyB',
			key: 'b',
		})
		expect(heard).toEqual([])
	})
})

describe('a key that was held', () => {
	it('by the shortcut, does not reach the page when it is released', () => {
		page.onShortcut.mockReturnValueOnce(true)
		expect(key(pageButton, 'keydown').defaultPrevented).toBe(true)
		key(pageButton, 'keypress')
		key(pageButton, 'keyup')
		expect(heard).toEqual([])

		// Only that release was its own.
		key(pageButton, 'keyup')
		expect(heard).toEqual([
			'keyup',
		])
	})

	it('is forgotten when the window loses the focus, and its release with it', () => {
		page.onShortcut.mockReturnValueOnce(true)
		key(pageButton, 'keydown')
		// Here `window` is not the object jsdom gives as the target.
		window.dispatchEvent(
			Object.defineProperty(new FocusEvent('blur'), 'target', {
				value: window,
			}),
		)
		key(pageButton, 'keyup')

		expect(heard).toEqual([
			'keyup',
		])
	})
})

describe('the focus', () => {
	const focus = (target: Element, type: string, relatedTarget?: Element) =>
		target.dispatchEvent(
			new FocusEvent(type, {
				...options,
				relatedTarget,
			}),
		)

	it('the page does not notice it goes to the bar', () => {
		focus(pageButton, 'focusout', host)
		focus(button, 'focusin', pageButton)
		expect(heard).toEqual([])

		focus(pageButton, 'focusin', host)
		focus(pageButton, 'blur')
		expect(heard).toEqual([
			'focusin',
			'blur',
		])
	})

	it('moves in silence, and only for that long, even when it fails', () => {
		isolation.silently(() => {
			focus(pageButton, 'focusin')
		})
		expect(() =>
			isolation.silently(() => {
				throw new Error('Gone')
			}),
		).toThrow('Gone')
		expect(heard).toEqual([])

		focus(pageButton, 'focusin')
		expect(heard).toEqual([
			'focusin',
		])
	})
})

it('leaves nothing behind when it is destroyed', () => {
	isolation.setFrozen(true)
	isolation.destroy()
	pointer(pageButton, 'click')

	expect(heard).toEqual([
		'click',
	])
})
