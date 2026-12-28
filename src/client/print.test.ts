// @vitest-environment jsdom
import { type SnapdomPlugin, snapdom } from '@zumer/snapdom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { takePrint } from './print.js'

vi.mock('@zumer/snapdom', () => ({
	snapdom: vi.fn(),
}))

const DRAWN = {
	height: 1800,
	width: 2880,
}

let painted: unknown[][]

beforeEach(() => {
	painted = []
	vi.mocked(snapdom).mockResolvedValue({
		toCanvas: async () => DRAWN,
	} as never)
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
		const context = {
			drawImage: (...values: unknown[]) => painted.push(values),
			fillRect: (...values: number[]) =>
				painted.push([
					context.fillStyle,
					...values,
				]),
			fillStyle: '',
		}

		return context as never
	})
})

afterEach(() => {
	document.body.innerHTML = ''
	document.body.removeAttribute('style')
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

const placed = (
	node: Element | null,
	...[x, y, width, height]: [
		number,
		number,
		number,
		number,
	]
) => {
	if (node) {
		node.getBoundingClientRect = () => new DOMRect(x, y, width, height)
	}
}

it('covers passwords, codes and cards, on top of what was drawn', async () => {
	vi.stubGlobal('devicePixelRatio', 2)
	document.body.style.backgroundColor = 'rgb(10, 20, 30)'
	document.body.innerHTML = `
		<input name="email" autocomplete="email">
		<input name="password" type="password">
		<input name="code" autocomplete="one-time-code">
		<input name="card" autocomplete="cc-number">
	`

	for (const [index, field] of [
		...document.querySelectorAll('input'),
	].entries()) {
		placed(field, 10, index * 100, 200, 40)
	}

	const { canvas, ratio } = await takePrint()

	expect(ratio).toBe(2)
	expect([
		canvas.width,
		canvas.height,
	]).toEqual([
		2880,
		1800,
	])
	expect(painted).toEqual([
		[
			'rgb(10, 20, 30)',
			0,
			0,
			2880,
			1800,
		],
		[
			DRAWN,
			0,
			0,
		],
		...[
			200,
			400,
			600,
		].map((y) => [
			'#6b7280',
			20,
			y,
			400,
			80,
		]),
	])
})

it('takes only what is on view, and never the bar', async () => {
	await takePrint()

	expect(snapdom).toHaveBeenCalledWith(
		document.documentElement,
		expect.objectContaining({
			clip: 'viewport',
			exclude: [
				'[data-react-reviewer]',
			],
			excludeMode: 'remove',
		}),
	)
})

it.each([
	[
		3,
		2,
	],
	[
		1.5,
		1.5,
	],
	[
		0,
		1,
	],
])('on a screen of %d pixels per point, takes %d', async (screen, taken) => {
	vi.stubGlobal('devicePixelRatio', screen)

	expect((await takePrint()).ratio).toBe(taken)
	expect(snapdom).toHaveBeenLastCalledWith(
		expect.anything(),
		expect.objectContaining({
			dpr: taken,
		}),
	)
})

/** Runs what `takePrint` adds to snapDOM, over a copy like the one it makes. */
async function afterClone(nodeMap: Map<Node, Node> | undefined) {
	await takePrint()
	const plugins = vi.mocked(snapdom).mock.lastCall?.[1]
		?.plugins as SnapdomPlugin[]

	for (const plugin of plugins) {
		await plugin.afterClone?.({
			nodeMap,
		} as never)
	}
}

/**
 * A row scrolled 100 to the left, with its first two cells pinned. snapDOM took
 * them out of the copy, and left a placeholder in the place of each one.
 */
function pinnedRow() {
	document.body.innerHTML = `
		<table><tbody><tr>
			<td style="position: sticky">Order</td>
			<td style="position: sticky">Customer</td>
			<td style="padding: 0 8px"></td>
			<td style="padding: 0 8px">Total</td>
		</tr></tbody></table>
	`
	const row = document.querySelector('tr') as HTMLTableRowElement
	const [order, customer, spacer, total] = row.children
	placed(row, -100, 50, 800, 40)
	placed(order as Element, 0, 50, 120, 40)
	placed(customer as Element, 120, 50, 200, 40)
	placed(spacer as Element, 220, 50, 4, 40)
	placed(total as Element, 224, 50, 300, 40)
	const rowClone = row.cloneNode(true) as HTMLTableRowElement
	const clones = [
		...rowClone.cells,
	]
	const map = new Map<Node, Node>([
		[
			rowClone,
			row,
		],
		...clones.map(
			(
				clone,
				index,
			): [
				Node,
				Node,
			] => [
				clone,
				row.children[index] as Element,
			],
		),
	])

	for (const clone of clones.slice(0, 2)) {
		const placeholder = document.createElement('td')
		placeholder.setAttribute('data-snap-ph', '')
		placeholder.style.cssText = 'width: 90px; visibility: hidden'
		clone.replaceWith(placeholder)
		clone.style.position = 'absolute'
	}

	return {
		clones,
		map,
		rowClone,
	}
}

it('puts a pinned cell back in its row, moved by what was scrolled', async () => {
	const { clones, map, rowClone } = pinnedRow()
	await afterClone(map)

	expect([
		...rowClone.cells,
	]).toEqual(clones)
	expect(rowClone.querySelector('[data-snap-ph]')).toBeNull()
	expect(
		clones.slice(0, 2).map(({ style }) => [
			style.position,
			style.left,
			style.top,
			style.width,
			style.visibility,
		]),
	).toEqual([
		[
			'relative',
			'100px',
			'0px',
			'90px',
			'',
		],
		[
			'relative',
			'100px',
			'0px',
			'90px',
			'',
		],
	])
})

it('keeps a spacer narrower than its padding from growing', async () => {
	const { clones, map } = pinnedRow()
	await afterClone(map)

	expect(clones[2]?.style.width).toBe('4px')
	expect(clones[2]?.style.paddingLeft).toBe('0px')
	expect(clones[3]?.style.width).toBe('')
	expect(clones[3]?.style.paddingLeft).toBe('8px')
})

it('leaves a pinned cell where snapDOM put it, when its row is not in the copy', async () => {
	const { clones, map, rowClone } = pinnedRow()
	map.delete(rowClone)
	await afterClone(map)

	expect(clones[0]?.style.position).toBe('absolute')
	expect(rowClone.querySelectorAll('[data-snap-ph]')).toHaveLength(2)
})

it('draws no scrollbar in what scrolls, and touches nothing else', async () => {
	const sizes = {
		long: [
			900,
			100,
			50,
			50,
		],
		short: [
			100,
			100,
			50,
			50,
		],
		wide: [
			100,
			100,
			900,
			50,
		],
	}
	const map = new Map<Node, Node>()
	const clones = Object.entries(sizes).map(
		([name, [scrollHeight, clientHeight, scrollWidth, clientWidth]]) => {
			const original = document.createElement('div')
			Object.defineProperties(original, {
				clientHeight: {
					value: clientHeight,
				},
				clientWidth: {
					value: clientWidth,
				},
				scrollHeight: {
					value: scrollHeight,
				},
				scrollWidth: {
					value: scrollWidth,
				},
			})
			const clone = document.createElement('div')
			map.set(clone, original)
			map.set(document.createTextNode('text'), document.createTextNode('text'))

			return {
				clone,
				name,
			}
		},
	)
	await afterClone(map)

	expect(
		clones
			.filter(({ clone }) => clone.style.scrollbarWidth === 'none')
			.map(({ name }) => name),
	).toEqual([
		'long',
		'wide',
	])
})

it('goes on when snapDOM does not say what it copied', async () => {
	await expect(afterClone(undefined)).resolves.toBeUndefined()
})
