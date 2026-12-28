// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

import { handlersOf } from './dom.js'
import type { Entry } from './entries.js'
import { createViewer } from './viewer.js'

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

const RESOLVED = {
	resolution: {
		screens: [
			{
				screenshot: '001-list.png',
				title: 'List',
			},
			{
				screenshot: '001-detail.png',
			},
		],
		summary: 'Closer.',
	},
	status: 'resolved',
}

afterEach(() => {
	document.body.innerHTML = ''
	vi.restoreAllMocks()
})

function open(change: object = {}, text = '') {
	const hooks = {
		onApprove: vi.fn(),
		onClose: vi.fn(),
		onReopen: vi.fn(),
		onText: vi.fn(),
	}
	const node = createViewer(
		entryOf({
			...RESOLVED,
			...change,
		}),
		text,
		hooks,
	)
	node.addEventListener('keydown', (event) =>
		handlersOf(node)?.keydown?.(event),
	)
	document.body.append(node)
	const press = (key: string) => {
		const button = node.querySelector(`[data-key="${key}"]`)
		expect(button).not.toBeNull()
		handlersOf(button as Element)?.click?.(new MouseEvent('click'))
	}

	return {
		field: node.querySelector('textarea') as HTMLTextAreaElement,
		hooks,
		node,
		press,
	}
}

const figuresOf = (node: Element) =>
	[
		...node.querySelectorAll('figure'),
	].map((figure) => [
		figure.querySelector('figcaption')?.textContent,
		figure.querySelector('img')?.getAttribute('src'),
	])

it('shows before, and after on each screen the resolution touched', () => {
	const { node } = open()
	const folder = `/@react-reviewer/files/${ROUND}`

	expect(figuresOf(node)).toEqual([
		[
			'Before',
			`${folder}/001-screen.png`,
		],
		[
			'After, List',
			`${folder}/001-list.png`,
		],
		[
			'After',
			`${folder}/001-detail.png`,
		],
	])
	expect(node.querySelector('.compare.single')).toBeNull()
})

it('uses the whole width without a before, and says there is no after', () => {
	const { node } = open({
		resolution: {
			summary: 'Closer.',
		},
		screenshots: {
			crop: null,
			screen: null,
		},
	})

	expect(figuresOf(node)).toEqual([])
	expect(node.querySelector('.compare.single')?.textContent).toBe(
		'No screenshot was attached to the resolution.',
	)
})

it('says which screenshot is not in the folder, and keeps the others', () => {
	const { node } = open()
	node.querySelector('img')?.dispatchEvent(new Event('error'))

	expect(node.querySelector('figure')?.textContent).toBe(
		'BeforeThis screenshot is not in the folder of the round.',
	)
	expect(node.querySelectorAll('img')).toHaveLength(2)
})

it('reopens only with what is still missing', () => {
	const { field, hooks, node, press } = open({}, '  ')
	press('reopen:send')

	expect(hooks.onReopen).not.toHaveBeenCalled()
	expect(node.querySelector('[role="alert"]')?.textContent).toBe(
		'Say what is still missing to reopen it.',
	)
	expect(document.activeElement).toBe(field)

	field.value = ' Still tight '
	handlersOf(field)?.input?.(new InputEvent('input'))
	expect(hooks.onText).toHaveBeenCalledWith(' Still tight ')
	press('reopen:send')
	expect(hooks.onReopen).toHaveBeenCalledWith('Still tight')
})

it('approves with one press', () => {
	const { hooks, press } = open()
	press('approve')

	expect(hooks.onApprove).toHaveBeenCalledOnce()
	expect(hooks.onReopen).not.toHaveBeenCalled()
})

it('asks for no decision on what was already approved', () => {
	const { node } = open({
		status: 'approved',
	})

	expect(node.querySelector('textarea')).toBeNull()
	expect(node.querySelector('[data-key="approve"]')).toBeNull()
	expect(node.querySelector('.talk')?.textContent).toContain('Closer.')
})

it('Tab does not leave it, and Escape closes it', () => {
	vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([
		new DOMRect(0, 0, 10, 10),
	] as never)
	const { hooks, node } = open({
		status: 'approved',
	})
	const type = (key: string) => {
		const event = new KeyboardEvent('keydown', {
			bubbles: true,
			cancelable: true,
			key,
		})
		document.activeElement?.dispatchEvent(event)

		return event.defaultPrevented
	}
	node.querySelector<HTMLElement>('[data-key="close"]')?.focus()

	// It is the only stop there is: the page behind never gets the focus.
	expect(type('Tab')).toBe(true)
	expect(document.activeElement?.getAttribute('data-key')).toBe('close')
	expect(hooks.onClose).not.toHaveBeenCalled()
	type('Escape')
	expect(hooks.onClose).toHaveBeenCalledOnce()
})
