// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

import { handlersOf } from './dom.js'
import { createPositionMenu } from './position-menu.js'

afterEach(() => {
	document.body.innerHTML = ''
})

function open() {
	const hooks = {
		onChoose: vi.fn(),
		onClose: vi.fn(),
	}
	const menu = createPositionMenu('top-left', hooks)
	menu.addEventListener('keydown', (event) =>
		handlersOf(menu)?.keydown?.(event),
	)
	document.body.append(menu)
	menu.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()

	return {
		hooks,
		type: (key: string) => {
			const event = new KeyboardEvent('keydown', {
				bubbles: true,
				cancelable: true,
				key,
			})
			document.activeElement?.dispatchEvent(event)

			return event.defaultPrevented
		},
	}
}

it('left and right go through the places too, around both ends', () => {
	const { type } = open()

	type('ArrowLeft')
	expect(document.activeElement?.textContent).toBe('Bottom right')
	type('ArrowRight')
	type('ArrowRight')
	expect(document.activeElement?.textContent).toBe('Top right')
})

it.each([
	'Escape',
	'Tab',
])('%s closes it, without choosing', (key) => {
	const { hooks, type } = open()

	expect(type(key)).toBe(true)
	expect(hooks.onClose).toHaveBeenCalledOnce()
	expect(hooks.onChoose).not.toHaveBeenCalled()
})

it('leaves any other key to the browser', () => {
	const { hooks, type } = open()

	expect(type('a')).toBe(false)
	expect(hooks.onClose).not.toHaveBeenCalled()
	expect(document.activeElement?.textContent).toBe('Top left')
})
