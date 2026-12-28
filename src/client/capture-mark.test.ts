// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	generalNote,
	markArea,
	markElement,
	markPage,
	markRect,
	pageTheme,
} from './capture-mark.js'
import { componentsAt, serverComponentsAt } from './components.js'
import { framedIn } from './design.js'

import { NewMarkSchema } from '../schema.js'

vi.mock('./components.js', () => ({
	componentsAt: vi.fn(() => []),
	serverComponentsAt: vi.fn(() => []),
}))
vi.mock('./design.js', () => ({
	framedIn: vi.fn(() => null),
}))

const host = document.createElement('div')
/** The dot the browser would paint with the background of the page. */
let dot: number[]

beforeEach(() => {
	dot = [
		255,
		255,
		255,
	]
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
		(() => ({
			fillRect: vi.fn(),
			getImageData: () => ({
				data: dot,
			}),
		})) as never,
	)
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
		function (this: Element) {
			const [x = 0, y = 0, width = 0, height = 0] = (
				this.getAttribute('data-rect') ?? ''
			)
				.split(' ')
				.map(Number)

			return new DOMRect(x, y, width, height)
		},
	)
	vi.stubGlobal('CSS', {
		escape: (text: string) => text,
	})
	vi.stubGlobal('innerWidth', 1000)
	vi.stubGlobal('innerHeight', 800)
	vi.stubGlobal('scrollX', 0)
	vi.stubGlobal('scrollY', 250.4)
	vi.stubGlobal('devicePixelRatio', 2)
	document.title = 'Orders'
})

afterEach(() => {
	document.body.innerHTML = ''
	document.documentElement.lang = ''
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	vi.mocked(componentsAt).mockReturnValue([])
	vi.mocked(serverComponentsAt).mockReturnValue([])
	vi.mocked(framedIn).mockReturnValue(null)
})

const one = (selector: string) => document.querySelector(selector) as Element
const rect = (x: number, y: number, width: number, height: number) => ({
	height,
	width,
	x,
	y,
})

describe('the theme', () => {
	it('is the one seen in the background', () => {
		expect(pageTheme()).toBe('light')
		dot = [
			20,
			24,
			30,
		]
		expect(pageTheme()).toBe('dark')
		// A pure blue looks dark, a pure green does not.
		dot = [
			0,
			0,
			255,
		]
		expect(pageTheme()).toBe('dark')
		dot = [
			0,
			255,
			0,
		]
		expect(pageTheme()).toBe('light')
	})

	it('is light when the browser does not let it look', () => {
		vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null)

		expect(pageTheme()).toBe('light')
	})
})

describe('an element', () => {
	it('is kept with the click inside it, and its place in the document', () => {
		document.body.innerHTML =
			'<main><button data-rect="100.4 50 80 20">Save</button></main>'
		const mark = markElement('shop', one('button'), {
			x: 110,
			y: 58,
		})

		expect(mark.mark).toEqual({
			area_in_element: null,
			click_in_element: {
				x: 10,
				y: 8,
			},
			covers: [],
			in_document: rect(100, 300, 80, 20),
			in_viewport: rect(100, 50, 80, 20),
			mode: 'element',
		})
		expect(mark.element).toMatchObject({
			name: 'Save',
			role: 'button',
			selector: 'main > button',
		})
		expect(
			NewMarkSchema.safeParse({
				...mark,
				comment: 'Blue',
				scope: {
					type: 'here',
				},
			}).success,
		).toBe(true)
	})

	it('chosen by keyboard has no click', () => {
		document.body.innerHTML = '<button data-rect="0 0 80 20">Save</button>'

		expect(
			markElement('shop', one('button'), null).mark?.click_in_element,
		).toBeNull()
	})

	it('says its components, of the page first, each once, with the files known', () => {
		document.body.innerHTML = '<button>Save</button>'
		const component = (name: string, file: string | null) => ({
			file,
			kind: 'Block',
			matches: () => ({
				total: 0,
				visible: [],
			}),
			name,
		})
		vi.mocked(componentsAt).mockReturnValue([
			component('SaveButton', '/src/save-button.tsx'),
			component('OrderPage', null),
		])
		vi.mocked(serverComponentsAt).mockReturnValue([
			component('OrderPage', '/server/page.js:1:1'),
			component('OrderLayout', '/server/layout.js:1:1'),
		])
		const mark = markElement('shop', one('button'), null)

		expect(mark.components).toEqual([
			'SaveButton',
			'OrderPage',
			'OrderLayout',
		])
		expect(mark.component_files).toEqual({
			OrderLayout: '/server/layout.js:1:1',
			SaveButton: '/src/save-button.tsx',
		})
	})
})

it('an area is kept from the corner of what contains it, with what it covers', () => {
	document.body.innerHTML =
		'<main data-rect="10 20 500 500"><p data-rect="30 40 50 20">Total</p></main>'
	document.elementsFromPoint = () => [
		one('main'),
	]
	const mark = markArea('shop', rect(20, 30, 100, 60), host)

	expect(mark.element?.tag).toBe('main')
	expect(mark.mark).toEqual({
		area_in_element: rect(10, 10, 100, 60),
		click_in_element: null,
		covers: [
			'Total',
		],
		in_document: rect(20, 280, 100, 60),
		in_viewport: rect(20, 30, 100, 60),
		mode: 'area',
	})
})

describe('the whole page', () => {
	it('is the window, and the components of what is on top', () => {
		document.body.innerHTML = '<p></p>'
		const mark = markPage('shop')
		expect(mark.mark).toMatchObject({
			in_document: rect(0, 250, 1000, 800),
			in_viewport: rect(0, 0, 1000, 800),
			mode: 'page',
		})
		expect(mark.element).toBeNull()
		expect(componentsAt).toHaveBeenLastCalledWith(document.body)

		document.body.innerHTML =
			'<main></main><div role="dialog"></div><div role="dialog" id="last"></div>'
		markPage('shop')
		expect(componentsAt).toHaveBeenLastCalledWith(one('#last'))
		for (const dialog of document.querySelectorAll('[role="dialog"]')) {
			dialog.remove()
		}
		markPage('shop')
		expect(componentsAt).toHaveBeenLastCalledWith(one('main'))
	})
})

describe('a general note', () => {
	it('keeps only how the screen was', () => {
		document.documentElement.lang = 'pt-BR'
		const note = generalNote('shop')

		expect(note).toEqual({
			app: 'shop',
			component_files: {},
			components: [],
			element: null,
			mark: null,
			page_title: 'Orders',
			screen: {
				height: 800,
				locale: 'pt-BR',
				pixel_ratio: 2,
				theme: 'light',
				width: 1000,
			},
			scroll: {
				containers: [],
				window: {
					x: 0,
					y: 250,
				},
			},
			url: window.location.href,
		})
		document.documentElement.lang = ''
		expect(generalNote('shop').screen.locale).toBe(navigator.language)
	})

	it('made in the Design, says how the app was set', () => {
		const design = {
			scenarios: {
				listOrders: 'empty',
			},
			url: 'http://blueprint.localhost/design',
		}
		vi.mocked(framedIn).mockReturnValue({
			design,
			shown: true,
		})

		expect(generalNote('shop').design).toEqual(design)
	})
})

it('a mark follows its element, and an area its corner', () => {
	document.body.innerHTML = '<main data-rect="10 20 500 500"></main>'
	const area = markArea('shop', rect(0, 0, 1, 1), host).mark

	expect(markRect(null, one('main'))).toEqual(rect(10, 20, 500, 500))
	expect(
		markRect(
			area && {
				...area,
				area_in_element: rect(5, 5, 100, 60),
			},
			one('main'),
		),
	).toEqual(rect(15, 25, 100, 60))
})
