// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	containerOf,
	coveredBy,
	describe as describeElement,
	locate,
	nameOf,
	reachableControls,
	roleOf,
	scrolledContainers,
	selectorOf,
	targetAt,
	textOf,
} from './anchor.js'

/** jsdom computes no sizes: here everything on the page has one. */
beforeEach(() => {
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
		new DOMRect(0, 0, 100, 20),
	)
	document.elementsFromPoint = () => []
	window.CSS ??= {} as typeof CSS
	CSS.escape = (text) => text.replace(/[^\w-]/gu, (found) => `\\${found}`)
})

afterEach(() => {
	document.body.innerHTML = ''
	vi.restoreAllMocks()
})

const row = (client: string, action = 'Deliver') =>
	`<tr><td>${client}</td><td>Main Street</td><td><button>${action}</button></td></tr>`

function page(html: string) {
	document.body.innerHTML = html
}

const table = (...rows: string[]) =>
	page(`<main><table><tbody>${rows.join('')}</tbody></table></main>`)

const buttonOf = (client: string) => {
	const found = [
		...document.querySelectorAll('tr'),
	].find((item) => item.textContent?.includes(client))

	return found?.querySelector('button') as HTMLButtonElement
}

const record = (element: Element) => ({
	element: describeElement(element),
	mark: null,
})

describe('role and name', () => {
	it.each([
		[
			'<button aria-label="Close">x</button>',
			'button',
			'Close',
		],
		[
			'<a href="/a">Open   invoice</a>',
			'link',
			'Open invoice',
		],
		[
			'<input type="search" placeholder="Search">',
			'searchbox',
			'Search',
		],
		[
			'<div role="menuitem">Remove</div>',
			'menuitem',
			'Remove',
		],
		[
			'<div>loose</div>',
			'',
			'',
		],
		[
			'<a title="A place in the page">Total</a>',
			'',
			'A place in the page',
		],
		[
			'<input type="email" placeholder="you@example.com">',
			'textbox',
			'you@example.com',
		],
		[
			'<img alt="The logo" src="/logo.svg">',
			'img',
			'The logo',
		],
		[
			'<button title="Close"><svg></svg></button>',
			'button',
			'Close',
		],
		[
			'<button aria-labelledby="gone first">Save<i id="first">Save the order</i></button>',
			'button',
			'Save the order',
		],
		[
			'<button aria-labelledby="gone">Save</button>',
			'button',
			'Save',
		],
	])('%s', (html, role, name) => {
		page(html)
		const element = document.body.firstElementChild as Element

		expect(roleOf(element)).toBe(role)
		expect(nameOf(element)).toBe(name)
	})

	it('uses the field label', () => {
		page('<label for="city">City</label><input id="city">')

		expect(nameOf(document.querySelector('input') as Element)).toBe('City')
	})

	it('goes on to the next name when the label of the field is empty', () => {
		page('<label for="city"></label><input id="city" placeholder="Where">')

		expect(nameOf(document.querySelector('input') as Element)).toBe('Where')
	})

	it('reads what people read, cut when it is long', () => {
		page(`<p>One <b>two</b><script>three</script></p><p>${'a'.repeat(200)}</p>`)
		const [short, long] = document.querySelectorAll('p')

		expect(textOf(short as Element)).toBe('One two')
		expect(textOf(long as Element)).toBe(`${'a'.repeat(159)}…`)
	})
})

describe('finding again', () => {
	it('by name and surroundings, when a row is added before it', () => {
		table(row('Grace'), row('Ada'))
		const saved = record(buttonOf('Ada'))
		table(row('New customer'), row('Grace'), row('Ada'))

		expect(locate(saved)).toEqual({
			by: 'name',
			element: buttonOf('Ada'),
		})
	})

	it('does not point at another customer when the marked row is gone', () => {
		table(row('Grace Hopper'), row('Ada'))
		const saved = record(buttonOf('Grace Hopper'))
		page(
			`<main><table><tbody><tr><td>Ada</td><td>Harbor Road</td><td><button>Deliver</button></td></tr></tbody></table></main>`,
		)

		expect(locate(saved)).toBeNull()
	})

	it('by text, when the element has no name', () => {
		page('<main><section><h2>Contact</h2><p>Phone</p></section></main>')
		const saved = record(document.querySelector('p') as Element)
		page(
			'<main><div><section><h2>Contact</h2><span>new</span><p>Phone</p></section></div></main>',
		)

		expect(locate(saved)).toEqual({
			by: 'text',
			element: document.querySelector('p'),
		})
	})

	it('by selector, when the text changed and the surroundings did not', () => {
		table(row('Grace'), row('Ada'))
		const saved = record(buttonOf('Ada'))
		table(row('Grace'), row('Ada', 'Close order'))

		expect(locate(saved)).toEqual({
			by: 'selector',
			element: buttonOf('Ada'),
		})
	})

	it('last by position, and only with the same surroundings', () => {
		table(row('Grace'), row('Ada'))
		const saved = {
			...record(buttonOf('Ada')),
			mark: {
				area_in_element: null,
				click_in_element: null,
				covers: [],
				in_document: {
					height: 20,
					width: 100,
					x: 0,
					y: 0,
				},
				in_viewport: {
					height: 20,
					width: 100,
					x: 0,
					y: 0,
				},
				mode: 'element' as const,
			},
		}
		table(row('New'), row('Grace'), row('Ada', 'Close order'))
		document.elementsFromPoint = () => [
			buttonOf('Ada'),
		]

		expect(locate(saved)).toEqual({
			by: 'position',
			element: buttonOf('Ada'),
		})

		document.elementsFromPoint = () => [
			buttonOf('New'),
		]
		table(row('New', 'Other'))
		expect(locate(saved)).toBeNull()
	})

	it('does not mistake a dialog button for the same one outside', () => {
		page(
			'<div role="dialog" aria-label="New place"><button>Save</button></div>',
		)
		const saved = record(document.querySelector('button') as Element)
		page('<main><button>Save</button></main>')

		expect(locate(saved)).toBeNull()
	})

	it('does not choose between two equals nothing tells apart', () => {
		page('<main><p>Price</p><button>Edit</button></main>')
		const saved = record(document.querySelector('button') as Element)
		page(
			'<main><div><p>Price</p><button>Edit</button></div><div><p>Price</p><button>Edit</button></div></main>',
		)

		expect(locate(saved)).toBeNull()
	})
})

describe('finding again, the rare cases', () => {
	it('a mark without an element, or with a selector no browser reads', () => {
		expect(
			locate({
				element: null,
				mark: null,
			}),
		).toBeNull()

		page('<main><p>Price</p><button>Edit</button></main>')
		const saved = record(document.querySelector('button') as Element)
		saved.element.selector = 'main > ['

		expect(locate(saved)).toEqual({
			by: 'name',
			element: document.querySelector('button'),
		})
	})

	it('between two equals, the one at the same selector', () => {
		page('<main><p>Price</p><button>Edit</button><button>Edit</button></main>')
		const second = document.querySelectorAll('button')[1] as Element
		const saved = record(second)
		// Its text around changed a little: the exact match is out.
		saved.element.near = [
			...saved.element.near,
			'Gone',
		]

		expect(locate(saved)).toEqual({
			by: 'name',
			element: second,
		})
	})

	it('one with nothing around it, by its selector', () => {
		page('<main><input></main>')
		const saved = record(document.querySelector('input') as Element)
		page('<main><p>New</p><input></main>')

		expect(locate(saved)).toEqual({
			by: 'selector',
			element: document.querySelector('input'),
		})
	})

	it('knows the dialog by its title when it has no name', () => {
		page('<div role="dialog"><h2>New place</h2><button>Save</button></div>')

		expect(
			describeElement(document.querySelector('button') as Element)
				.inside_dialog,
		).toBe('New place')
	})

	it('of a row with nothing else in it, takes what is around the list', () => {
		page(
			'<main><section><h2>Orders</h2><ul><li><button>Open</button></li></ul></section></main>',
		)

		expect(
			describeElement(document.querySelector('button') as Element),
		).toMatchObject({
			in_repeated_item: false,
			near: [
				'Orders',
			],
			near_only_here: [],
		})
	})
})

/** Here each element says its place, as `x y width height`. */
describe('by its place on the screen', () => {
	const host = document.createElement('div')

	beforeEach(() => {
		vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(
			function (this: Element) {
				const [x = 0, y = 0, width = 0, height = 0] = (
					this.getAttribute('data-rect') ?? ''
				)
					.split(' ')
					.map(Number)

				return new DOMRect(x, y, width, height)
			},
		)
	})

	const one = (selector: string) => document.querySelector(selector) as Element
	const hit = (...elements: Element[]) => {
		document.elementsFromPoint = () => elements
	}
	const rect = (x: number, y: number, width: number, height: number) => ({
		height,
		width,
		x,
		y,
	})

	it('an icon stands for its button, looking through the bar', () => {
		page('<button><svg><path/></svg></button>')
		hit(host, one('path'))

		expect(targetAt(5, 5, host)).toBe(one('button'))
	})

	it('a loose drawing stands for what is around it', () => {
		page('<figure><svg><path/></svg></figure>')
		hit(one('path'))

		expect(targetAt(5, 5, host)).toBe(one('figure'))
	})

	it('a disabled control counts, though the browser skips it', () => {
		page(
			'<div><button style="pointer-events: none" data-rect="10 10 80 20">Save</button><button data-rect="100 10 80 20">Cancel</button></div>',
		)
		hit(one('div'))

		expect(targetAt(20, 15, host)).toBe(one('button'))
		expect(targetAt(5, 15, host)).toBe(one('div'))
		expect(targetAt(95, 15, host)).toBe(one('div'))
		expect(targetAt(20, 5, host)).toBe(one('div'))
		expect(targetAt(20, 40, host)).toBe(one('div'))
		// This one takes the pointer: the browser would have given it.
		expect(targetAt(120, 15, host)).toBe(one('div'))
	})

	it('outside of everything is the body, and only the bar is nothing', () => {
		page('<p>Text</p>')
		hit(document.documentElement)
		expect(targetAt(5, 5, host)).toBe(document.body)
		hit(host)
		expect(targetAt(5, 5, host)).toBeNull()
	})

	it('an area belongs to the smallest one that contains it whole', () => {
		page(
			'<main data-rect="0 0 500 500"><section data-rect="10 10 200 200"><p data-rect="20 20 50 20">Text</p></section></main>',
		)
		hit(one('p'))

		expect(containerOf(rect(25, 22, 10, 10), host)).toBe(one('p'))
		expect(containerOf(rect(15, 15, 60, 40), host)).toBe(one('section'))
		expect(containerOf(rect(15, 15, 300, 40), host)).toBe(one('main'))
		expect(containerOf(rect(15, 15, 900, 40), host)).toBe(document.body)
		hit()
		expect(containerOf(rect(25, 22, 10, 10), host)).toBe(document.body)
	})

	it('an area says what is inside it, once each, up to twenty', () => {
		page(
			`<main data-rect="0 0 500 500"><h2 data-rect="10 10 100 20">Orders</h2><button aria-label="Close" data-rect="120 10 20 20"></button><p data-rect="10 40 100 20">Total</p><p data-rect="10 60 100 20">Total</p><i data-rect="10 80 10 10"></i><b>No size</b><p data-rect="10 400 100 20">Out</p></main>`,
		)

		expect(coveredBy(rect(0, 0, 200, 100), one('main'))).toEqual([
			'Orders',
			'Close',
			'Total',
		])

		page(
			`<main>${Array.from(
				{
					length: 25,
				},
				(_, index) => `<p data-rect="0 0 10 10">Line ${index}</p>`,
			).join('')}</main>`,
		)
		expect(coveredBy(rect(0, 0, 200, 100), one('main'))).toHaveLength(20)
	})

	it('Tab reaches the controls one can see, and only of the open dialog', () => {
		page(
			'<button id="save" data-rect="0 0 80 20">Save</button><a href="#main" data-rect="0 0 1 1">Skip</a><h1 data-rect="0 40 200 30">Orders</h1><p data-rect="0 80 200 30">Text</p>',
		)
		host.innerHTML = '<button data-rect="0 0 80 20">Bar</button>'
		document.body.append(host)
		expect(reachableControls(host)).toEqual([
			one('#save'),
			one('h1'),
		])

		document.body.insertAdjacentHTML(
			'beforeend',
			'<div role="dialog" data-rect="0 0 300 300"><button id="ok" data-rect="0 0 80 20">OK</button></div><div role="dialog"><button data-rect="0 0 80 20">Closed</button></div>',
		)
		expect(reachableControls(host)).toEqual([
			one('#ok'),
		])
	})
})

describe('selector and scroll', () => {
	it('ignores a generated id and leads back to the same element', () => {
		page(
			'<main><div id="_r_5j_"><button>A</button><button>B</button></div></main>',
		)
		const second = document.querySelectorAll('button')[1] as Element
		const selector = selectorOf(second)

		expect(selector).not.toContain('_r_5j_')
		expect(document.querySelector(selector)).toBe(second)
	})

	it('starts at what someone named: an id, a test id', () => {
		page(
			'<section id="orders"><i></i><i></i></section><section data-testid="customers"><b></b></section>',
		)

		expect(selectorOf(document.querySelectorAll('i')[1] as Element)).toBe(
			'#orders > i:nth-of-type(2)',
		)
		expect(selectorOf(document.querySelector('b') as Element)).toBe(
			'[data-testid="customers"] > b',
		)
	})

	it('keeps what is scrolled inside', () => {
		page('<div role="dialog"><div class="content"><p>text</p></div></div>')
		const body = document.querySelector('.content') as HTMLElement
		body.scrollTop = 320

		expect(scrolledContainers()).toEqual([
			{
				left: 0,
				selector: '[role="dialog"] > div',
				top: 320,
			},
		])
	})
})
