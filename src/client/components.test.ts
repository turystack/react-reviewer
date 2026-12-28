// @vitest-environment jsdom
import {
	act,
	createElement,
	type FunctionComponent,
	forwardRef,
	memo,
} from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { componentsAt, serverComponentsAt } from './components.js'

let container: HTMLElement
let root: Root

beforeEach(() => {
	vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
		new DOMRect(0, 0, 100, 20),
	)
	container = document.body.appendChild(document.createElement('div'))
	root = createRoot(container)
})

afterEach(() => {
	act(() => root.unmount())
	container.remove()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

const NextStep = memo(function NextStep({ label }: { label: string }) {
	return createElement(
		'button',
		{
			type: 'button',
		},
		label,
	)
})
/** A short uppercase name, like one from a minified library. */
const Jf: FunctionComponent<{
	label: string
}> = ({ label }) =>
	createElement(NextStep, {
		label,
	})
const OrderTable = () =>
	createElement(
		'div',
		null,
		...[
			'Deliver',
			'Pack',
			'Cancel',
		].map((label) =>
			createElement(Jf, {
				key: label,
				label,
			}),
		),
	)
const Outlet = () => createElement(OrderTable)

it('goes from smallest to largest, without library names, and counts the equals', () => {
	act(() => root.render(createElement(Outlet)))
	const found = componentsAt(container.querySelector('button') as Element)

	expect(found.map(({ name }) => name)).toEqual([
		'NextStep',
		'OrderTable',
	])
	expect(found[0]?.kind).toBe('Button')
	expect(found[0]?.matches().total).toBe(3)
	expect(found[1]?.matches().total).toBe(1)
})

it('returns an empty list without React data', () => {
	container.innerHTML = '<button>Loose</button>'

	expect(componentsAt(container.querySelector('button') as Element)).toEqual([])
})

it('in Next, takes the components of the server and leaves out its own', () => {
	const place = (line: number) =>
		`about://React/Server/file:///shop/.next/dev/server/chunks/ssr/_1.js?16:${line}:474`
	const drawnBy = (name: string, line: number, above: object | null) => ({
		_debugOwner: {
			env: 'Server',
			name,
		},
		_debugStack: {
			stack: `Error\n    at fakeJSXCallSite (http://shop.localhost/_next/static/chunks/a.js:1:2)\n    at ${name} (${place(line)})`,
		},
		child: null,
		return: above,
		tag: 5,
		type: 'div',
	})
	container.innerHTML = '<button>Loose</button>'
	const button = container.querySelector('button') as Element
	Object.assign(button, {
		__reactFiber$test: drawnBy(
			'OrderActions',
			107,
			drawnBy('OrderPage', 9, {
				child: null,
				return: null,
				tag: 0,
				type: function AppRouter() {},
			}),
		),
	})
	vi.stubGlobal('__next_f', [])

	expect(serverComponentsAt(button)).toEqual([
		{
			file: '/_next/server/chunks/ssr/_1.js:107:474',
			name: 'OrderActions',
		},
		{
			file: '/_next/server/chunks/ssr/_1.js:9:474',
			name: 'OrderPage',
		},
	])
	expect(componentsAt(button)).toEqual([])
})

describe('what a component is', () => {
	const draw = (component: FunctionComponent) => {
		act(() => root.render(createElement(component)))
	}
	const found = (selector: string) =>
		componentsAt(container.querySelector(selector) as Element)

	it.each([
		[
			'Dialog',
			() =>
				createElement('div', {
					role: 'dialog',
				}),
		],
		[
			'Field',
			() => createElement('select'),
		],
		[
			'Row',
			() =>
				createElement('div', {
					role: 'row',
				}),
		],
		[
			'Block',
			() => createElement('div'),
		],
	])('by what it draws: %s', (kind, drawn) => {
		const OrderPart = () => drawn()
		draw(OrderPart)

		expect(found(':scope > *')[0]?.kind).toBe(kind)
	})

	it('a table that takes most of it, or a screen that takes most of the window', () => {
		const sizes: Record<string, DOMRect> = {
			DIV: new DOMRect(0, 0, 400, 300),
			TABLE: new DOMRect(0, 0, 400, 250),
		}
		vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(
			function (this: Element) {
				return sizes[this.tagName] ?? new DOMRect(0, 0, 10, 10)
			},
		)
		const OrderList = () =>
			createElement('div', null, createElement('table'), createElement('i'))
		draw(OrderList)
		expect(found('i')[0]?.kind).toBe('Table')

		sizes.TABLE = new DOMRect(0, 0, 100, 100)
		draw(OrderList)
		expect(found('i')[0]?.kind).toBe('Block')

		sizes.DIV = new DOMRect(0, 0, window.innerWidth, window.innerHeight)
		draw(OrderList)
		expect(found('i')[0]?.kind).toBe('Screen')
	})

	it('takes the name it was given, also inside `forwardRef` and `memo`', () => {
		const Named = () => createElement('i')
		Named.displayName = 'OrderIcon'
		const Wrapped = forwardRef<HTMLElement>(function OrderLink(_, ref) {
			return createElement(
				'b',
				{
					ref,
				},
				createElement(Named),
			)
		})
		const Remembered = memo(Wrapped)
		Remembered.displayName = 'OrderCard'
		const OrderPage = () => createElement(Remembered)
		draw(OrderPage)

		expect(found('i').map(({ name }) => name)).toEqual([
			'OrderIcon',
			'OrderCard',
			'OrderPage',
		])
	})

	it('says a component once, though `memo` around `forwardRef` is two of them', () => {
		const OrderLink = memo(
			forwardRef(function OrderLink() {
				return createElement('i')
			}),
		)
		const OrderPage = () =>
			createElement(
				'div',
				null,
				createElement(OrderLink),
				createElement(OrderLink),
			)
		draw(OrderPage)
		const matches = found('i')

		expect(matches.map(({ name }) => name)).toEqual([
			'OrderLink',
			'OrderPage',
		])
		expect(matches[0]?.matches().total).toBe(2)
	})

	it('counts only the equals that are drawn, and shows the part in sight', () => {
		const OrderLine = ({ hidden = false }: { hidden?: boolean }) =>
			hidden ? null : createElement('b', null, createElement('i'))
		const OrderPage = () =>
			createElement(
				'div',
				null,
				createElement(OrderLine),
				createElement(OrderLine),
				createElement(OrderLine, {
					hidden: true,
				}),
			)
		draw(OrderPage)
		const [first, second] = container.querySelectorAll('b')
		;(first as Element).getBoundingClientRect = () =>
			new DOMRect(-20, 0, 100, 20)
		;(second as Element).getBoundingClientRect = () =>
			new DOMRect(0, 9000, 100, 20)

		expect(found('i')[0]?.matches()).toEqual({
			total: 2,
			visible: [
				{
					height: 20,
					width: 80,
					x: 0,
					y: 0,
				},
			],
		})
	})

	it('has no equals once it left the page', () => {
		const OrderIcon = () => createElement('i')
		draw(OrderIcon)
		const [match] = found('i')
		const drawn = container.querySelector('i') as Element
		act(() => root.render(null))

		for (const key of Object.keys(drawn)) {
			delete (drawn as unknown as Record<string, unknown>)[key]
		}

		expect(match?.matches()).toEqual({
			total: 0,
			visible: [],
		})
	})
})

describe('the file of a component', () => {
	/** A component and what it drew, as React describes them in development. */
	function fiberFrom(name: string, lines: string[], own = true) {
		const type = {
			[name]: () => null,
		}[name]
		const component: Record<string, unknown> = {
			child: null,
			return: null,
			sibling: null,
			stateNode: null,
			tag: 0,
			type,
		}
		component.child = {
			_debugOwner: own ? component : null,
			_debugStack: {
				stack: [
					'Error: react-stack-top-frame',
					...lines,
				].join('\n'),
			},
			child: null,
			return: component,
			sibling: null,
			stateNode: null,
			tag: 5,
			type: 'button',
		}
		container.innerHTML = '<button>Loose</button>'
		const button = container.querySelector('button') as Element
		Object.assign(button, {
			__reactFiber$test: component.child,
		})

		return componentsAt(button)
	}

	it.each([
		[
			'where its own function wrote it',
			[
				'    at jsxDEV (http://shop.localhost/node_modules/.vite/deps/react_jsx-dev-runtime.js:3:1)',
				'    at helper (http://shop.localhost/src/helper.tsx:1:1)',
				'    at OrderTable (http://shop.localhost/src/orders/order%20table.tsx?t=12:9:5)',
			],
			'/src/orders/order table.tsx',
		],
		[
			'the first file that is not of React, when its name is not there',
			[
				'    at http://shop.localhost/node_modules/react/jsx-runtime.js:1:1',
				'    at Object.render (http://shop.localhost/src/orders.tsx:4:2)',
			],
			'/src/orders.tsx',
		],
		[
			'the place in the bundle, where many files share an address',
			[
				'    at OrderTable (http://shop.localhost/_next/static/chunks/app.js:16:474)',
			],
			'/_next/static/chunks/app.js:16:474',
		],
		[
			'nothing, when the stack says no address',
			[
				'    at OrderTable (<anonymous>)',
			],
			null,
		],
	])('is %s', (_, lines, file) => {
		expect(fiberFrom('OrderTable', lines)).toMatchObject([
			{
				file,
				name: 'OrderTable',
			},
		])
	})

	it('is not known when nothing it draws was written in it', () => {
		expect(
			fiberFrom(
				'OrderTable',
				[
					'    at Shell (http://shop.localhost/src/shell.tsx:1:1)',
				],
				false,
			),
		).toMatchObject([
			{
				file: null,
			},
		])
	})

	it('of a library leaves the component out', () => {
		expect(
			fiberFrom('OrderTable', [
				'    at OrderTable (http://shop.localhost/node_modules/.vite/deps/table.js:9:5)',
			]),
		).toEqual([])
	})
})

it('a React that changed inside gives no components, and no error', () => {
	container.innerHTML = '<button>Loose</button>'
	const button = container.querySelector('button') as Element
	Object.assign(button, {
		__reactFiber$test: {
			get return() {
				throw new Error('It is another shape')
			},
		},
	})

	expect(componentsAt(button)).toEqual([])
})
