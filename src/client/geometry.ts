import type { Rect } from '../schema.js'

export function rectOf(element: Element): Rect {
	const { height, width, x, y } = element.getBoundingClientRect()

	return {
		height,
		width,
		x,
		y,
	}
}

export function rounded(rect: Rect): Rect {
	return {
		height: Math.round(rect.height),
		width: Math.round(rect.width),
		x: Math.round(rect.x),
		y: Math.round(rect.y),
	}
}

export function intersection(left: Rect, right: Rect): Rect | null {
	const x = Math.max(left.x, right.x)
	const y = Math.max(left.y, right.y)
	const width = Math.min(left.x + left.width, right.x + right.width) - x
	const height = Math.min(left.y + left.height, right.y + right.height) - y

	return width > 0 && height > 0
		? {
				height,
				width,
				x,
				y,
			}
		: null
}

export function union(rects: Rect[]): Rect | null {
	const filled = rects.filter((rect) => rect.width > 0 && rect.height > 0)

	if (filled.length === 0) {
		return null
	}

	const x = Math.min(...filled.map((rect) => rect.x))
	const y = Math.min(...filled.map((rect) => rect.y))

	return {
		height: Math.max(...filled.map((rect) => rect.y + rect.height)) - y,
		width: Math.max(...filled.map((rect) => rect.x + rect.width)) - x,
		x,
		y,
	}
}

export function viewport(): Rect {
	return {
		height: window.innerHeight,
		width: window.innerWidth,
		x: 0,
		y: 0,
	}
}

function clips(style: CSSStyleDeclaration): boolean {
	return `${style.overflowX} ${style.overflowY}` !== 'visible visible'
}

/** The part of `rect` that the panels around `element` let through. */
export function visiblePart(
	element: Element,
	rect: Rect = rectOf(element),
): Rect | null {
	let part = intersection(rect, viewport())
	let fixed = getComputedStyle(element).position === 'fixed'

	for (
		let parent = element.parentElement;
		part && parent && !fixed && parent !== document.documentElement;
		parent = parent.parentElement
	) {
		const style = getComputedStyle(parent)

		// The body's `overflow` applies to the window, already counted.
		if (parent !== document.body && clips(style)) {
			part = intersection(part, rectOf(parent))
		}

		fixed = style.position === 'fixed'
	}

	return part
}

/** False when an open dialog or panel is on top of the element. */
export function isUncovered(
	element: Element,
	part: Rect,
	host: Element,
): boolean {
	const spots = [
		[
			0.5,
			0.5,
		],
		[
			0.05,
			0.1,
		],
		[
			0.95,
			0.1,
		],
		[
			0.05,
			0.9,
		],
		[
			0.95,
			0.9,
		],
	] as const

	return spots.some(([horizontal, vertical]) => {
		const top = document
			.elementsFromPoint(
				part.x + part.width * horizontal,
				part.y + part.height * vertical,
			)
			.find((hit) => hit !== host)

		return Boolean(top && (element.contains(top) || top.contains(element)))
	})
}
