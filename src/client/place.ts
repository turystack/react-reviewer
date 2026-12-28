import { intersection, visiblePart } from './geometry.js'

import { POSITIONS, type Position } from '../positions.js'
import type { Rect } from '../schema.js'

const KEY = 'react-reviewer:place'
/** The gap to the edges of the window, and between the bar and what it opens. */
export const EDGE = 8
export const DIALOG = ':is([role="dialog"], [role="alertdialog"])'

export type Place = {
	folded: boolean
	/** The one chosen in this browser; null follows the project's default. */
	position: Position | null
}

export function toPosition(value: unknown): Position | null {
	return POSITIONS.find((position) => position === value) ?? null
}

export const isAtTop = (position: Position) => position.startsWith('top')

export function readPlace(): Place {
	try {
		const place = JSON.parse(localStorage.getItem(KEY) ?? 'null')

		return {
			folded: place?.folded === true,
			position: toPosition(place?.position),
		}
	} catch {
		return {
			folded: false,
			position: null,
		}
	}
}

export function writePlace(place: Place): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(place))
	} catch {
		// It just does not remember the place next time.
	}
}

/** Keeps it between the edges of the window. */
export function inside(value: number, size: number, limit: number): number {
	return Math.max(EDGE, Math.min(value, limit - size - EDGE))
}

function spotAt(
	position: Position,
	{ height, width }: Pick<Rect, 'height' | 'width'>,
): Rect {
	// Without the scrollbar, which the window's own width counts.
	const limit = document.documentElement.clientWidth || window.innerWidth
	const x = position.endsWith('left')
		? EDGE
		: position.endsWith('right')
			? limit
			: (limit - width) / 2

	return {
		height,
		width,
		x: inside(x, width, limit),
		y: isAtTop(position)
			? EDGE
			: inside(window.innerHeight, height, window.innerHeight),
	}
}

function coversDialogControl(spot: Rect): boolean {
	return [
		...document.querySelectorAll(
			`${DIALOG} :is(button, a[href], input, select, textarea)`,
		),
	].some((control) => {
		const part = visiblePart(control)

		return part !== null && intersection(part, spot) !== null
	})
}

/**
 * Whether what opens at this place would hide a dialog or a side panel of the
 * page, or this other part of it, and would not on the other side.
 */
export function otherSideIsClear(
	place: Rect,
	other: Element | null = null,
): boolean {
	const parts = [
		...document.querySelectorAll(DIALOG),
		...(other?.isConnected
			? [
					other,
				]
			: []),
	].flatMap((part) => visiblePart(part) ?? [])
	const covers = (x: number) =>
		parts.some((part) =>
			intersection(part, {
				...place,
				x,
			}),
		)

	return covers(place.x) && !covers(window.innerWidth - place.x - place.width)
}

/**
 * The chosen position, unless the bar would cover a button of an open dialog or
 * panel there: then the first of the others that covers none.
 */
export function spotFor(
	position: Position,
	size: Pick<Rect, 'height' | 'width'>,
): Rect {
	const chosen = spotAt(position, size)

	if (!document.querySelector(DIALOG)) {
		return chosen
	}

	return (
		[
			chosen,
			...POSITIONS.map((other) => spotAt(other, size)),
		].find((spot) => !coversDialogControl(spot)) ?? chosen
	)
}

const CONTENT =
	'a, button, input, select, textarea, img, svg, canvas, video, iframe'

/** Whether something someone reads or uses is under this spot. */
function coversContent(spot: Rect, host: Element): boolean {
	const corners = [
		0.1,
		0.9,
	]
	const points = corners.flatMap((horizontal) =>
		corners.map((vertical) => ({
			x: spot.x + spot.width * horizontal,
			y: spot.y + spot.height * vertical,
		})),
	)

	return points.some(({ x, y }) => {
		const top = document.elementsFromPoint(x, y).find((hit) => hit !== host)

		return (
			top !== undefined &&
			(top.closest(CONTENT) !== null ||
				[
					...top.childNodes,
				].some((child) => {
					if (child.nodeType !== Node.TEXT_NODE || !child.textContent?.trim()) {
						return false
					}

					const range = document.createRange()
					range.selectNodeContents(child)

					return [
						...range.getClientRects(),
					].some((line) => intersection(line, spot))
				}))
		)
	})
}

/**
 * Where the number of a mark sits: on its top left corner, half outside. When
 * the window would cut that, as in a banner from edge to edge, on the first spot
 * along the mark with nothing under it. Never over another number.
 */
export function markerSpot(
	part: Rect,
	width: number,
	taken: Rect[],
	host: Element,
): Rect {
	const height = 24
	const limit = document.documentElement.clientWidth || window.innerWidth
	const spot = {
		height,
		width,
		x: part.x - 12,
		y: part.y - 12,
	}
	const isFree = (other: Rect) =>
		!taken.some((rect) => intersection(rect, other))

	if (spot.x < 0 || spot.y < 0) {
		const y = Math.max(2, part.y + Math.min((part.height - height) / 2, 8))
		const step = width + 4

		for (
			let x = Math.min(part.x + part.width, limit) - step;
			x >= Math.max(2, part.x);
			x -= step
		) {
			const inner = {
				...spot,
				x,
				y,
			}

			if (isFree(inner) && !coversContent(inner, host)) {
				return inner
			}
		}
	}

	spot.x = Math.max(2, Math.min(spot.x, limit - width - 2))
	spot.y = Math.max(2, Math.min(spot.y, window.innerHeight - height - 2))

	// Two marks in the same corner sit side by side.
	while (!isFree(spot)) {
		spot.x += width + 2
	}

	return spot
}
