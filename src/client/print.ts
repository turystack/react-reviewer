import { type SnapdomPlugin, snapdom } from '@zumer/snapdom'

import { contextOf, type Print, pageBackground } from './canvas.js'
import { rectOf } from './geometry.js'

const SECRET =
	'input[type="password"], input[autocomplete~="current-password"], input[autocomplete~="new-password"], input[autocomplete~="one-time-code"], input[autocomplete^="cc-"]'

/** A spacer column narrower than its own padding grew in the screenshot and pushed the next ones. */
function fitSpacers(row: Element, clones: Map<Node, Node>) {
	for (const cell of row.children) {
		const { width } = rectOf(cell)
		const clone = clones.get(cell)
		const style = getComputedStyle(cell)
		const padding =
			Number.parseFloat(style.paddingLeft) +
			Number.parseFloat(style.paddingRight)

		if (clone instanceof HTMLElement && width > 0 && width < padding) {
			clone.style.padding = '0'
			clone.style.width = `${width}px`
			clone.style.minWidth = '0'
		}
	}
}

/**
 * snapDOM detaches a pinned (`position: sticky`) table cell and puts it back on
 * top with the wrong column width: the first column covered the start of the
 * second. Here it returns to its row, moved only by how much it scrolled.
 */
const pinnedCells: SnapdomPlugin = {
	afterClone(context) {
		const originals = context.nodeMap as Map<Node, Node> | undefined

		if (!originals) {
			return
		}

		const clones = new Map<Node, Node>()

		for (const [clone, original] of originals) {
			clones.set(original, clone)
		}

		for (const [clone, original] of originals) {
			if (
				!(original instanceof HTMLTableCellElement) ||
				!(clone instanceof HTMLElement) ||
				clone.style.position !== 'absolute' ||
				getComputedStyle(original).position !== 'sticky'
			) {
				continue
			}

			const row = original.parentElement
			const placeholder = [
				...((row && (clones.get(row) as Element | undefined))?.children ?? []),
			].filter((cell) => cell.hasAttribute('data-snap-ph'))
			const pinned = [
				...(row?.children ?? []),
			].filter((cell) => getComputedStyle(cell).position === 'sticky')
			// Each returned cell stops being a placeholder: the next one is always the first.
			const slot = placeholder[0]

			if (!row || !slot || !pinned.includes(original)) {
				continue
			}

			const before = [
				...row.children,
			]
				.slice(0, original.cellIndex)
				.reduce((total, cell) => total + rectOf(cell).width, 0)
			const now = rectOf(original)
			const natural = rectOf(row)

			clone.style.cssText = (slot as HTMLElement).style.cssText
			clone.style.removeProperty('visibility')
			clone.style.position = 'relative'
			clone.style.left = `${now.x - natural.x - before}px`
			clone.style.top = `${now.y - natural.y}px`
			clone.style.right = 'auto'
			clone.style.bottom = 'auto'
			slot.replaceWith(clone)
			fitSpacers(row, clones)
		}
	},
	name: 'react-reviewer-pinned-cells',
}

/** No scrollbars in the screenshot, like a screen nobody is scrolling. */
const quietScrollbars: SnapdomPlugin = {
	afterClone(context) {
		for (const [clone, original] of (context.nodeMap as
			| Map<Node, Node>
			| undefined) ?? []) {
			if (
				clone instanceof HTMLElement &&
				original instanceof HTMLElement &&
				(original.scrollHeight > original.clientHeight ||
					original.scrollWidth > original.clientWidth)
			) {
				clone.style.scrollbarWidth = 'none'
			}
		}
	},
	name: 'react-reviewer-quiet-scrollbars',
}

/** The visible part of the page, without the bar and with password fields covered. */
export async function takePrint(): Promise<Print> {
	const ratio = Math.min(window.devicePixelRatio || 1, 2)
	const secrets = [
		...document.querySelectorAll(SECRET),
	].map(rectOf)
	const result = await snapdom(document.documentElement, {
		clip: 'viewport',
		dpr: ratio,
		exclude: [
			'[data-react-reviewer]',
		],
		excludeMode: 'remove',
		plugins: [
			pinnedCells,
			quietScrollbars,
		],
		scale: 1,
	})
	const drawn = await result.toCanvas()
	const canvas = document.createElement('canvas')
	canvas.width = drawn.width
	canvas.height = drawn.height
	const context = contextOf(canvas)
	context.fillStyle = pageBackground()
	context.fillRect(0, 0, canvas.width, canvas.height)
	context.drawImage(drawn, 0, 0)
	context.fillStyle = '#6b7280'

	for (const { height, width, x, y } of secrets) {
		context.fillRect(x * ratio, y * ratio, width * ratio, height * ratio)
	}

	return {
		canvas,
		ratio,
	}
}
