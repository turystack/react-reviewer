import { screenshotUrl } from './api.js'
import { CROP_MARGIN, contextOf, isOutline } from './canvas.js'
import { element, icon } from './dom.js'
import type { Entry } from './entries.js'
import { intersection } from './geometry.js'

import type { Mark, Rect } from '../schema.js'

/** The thumbnail's shape, as in the styles. */
const SHAPE = 104 / 72
/** How much of the page a thumbnail shows, at most: it follows the mark, while it can be read. */
const NEAR = 192
const FAR = 320
/** For a mark that does not fit whole, a closer look at the point. */
const CLOSE = 144

export type Frame = {
	/** Percentages of the thumbnail: the width of the image, and its corner. */
	left: number
	top: number
	width: number
}

/** One way to look at a mark: from where, and how much more than it needs. */
type Look = {
	at: 'point' | 'start'
	from: 'crop' | 'screen'
	times: number
}

const look = (from: Look['from'], at: Look['at'], times: number): Look => ({
	at,
	from,
	times,
})
const CLOSEST = look('crop', 'point', 1)
/**
 * The first one with something written in it is the one. Where the mark starts
 * there usually is; then it opens up, and the last ones leave the mark.
 */
const LOOKS = [
	CLOSEST,
	look('crop', 'start', 1),
	look('crop', 'point', 1.7),
	look('crop', 'point', 2.8),
	look('screen', 'point', 1.7),
	look('screen', 'point', 2.8),
	look('screen', 'point', 4),
]

/**
 * The part of the screenshot a thumbnail shows: around the point that was
 * clicked, or around the middle of what was marked. Null shows the image as it
 * comes.
 */
export function frameOf(
	{ mark, screen, screenshots }: Mark,
	{ at, from, times }: Look = CLOSEST,
): Frame | null {
	if (!mark || mark.mode === 'page') {
		return null
	}

	const { height, width, x, y } = mark.in_viewport
	const page: Rect = {
		height: screen.height,
		width: screen.width,
		x: 0,
		y: 0,
	}
	const seen = intersection(mark.in_viewport, page)
	const image =
		screenshots.crop && from === 'crop'
			? intersection(
					{
						height: height + CROP_MARGIN * 2,
						width: width + CROP_MARGIN * 2,
						x: x - CROP_MARGIN,
						y: y - CROP_MARGIN,
					},
					page,
				)
			: page

	if (!seen || !image) {
		return null
	}

	const widest =
		mark.mode === 'area' ? FAR : Math.max(NEAR, Math.min(seen.width / 4, FAR))
	const whole = seen.width + CROP_MARGIN
	const shownWidth = Math.min(
		image.width,
		times *
			Math.min(
				widest,
				Math.max(image.height * SHAPE, whole <= widest ? whole : CLOSE),
			),
	)
	const shownHeight = shownWidth / SHAPE
	const click = mark.click_in_element
	/** The middle of the mark when it fits, or else the point someone pressed. */
	const middle = (
		start: number,
		size: number,
		shown: number,
		point?: number,
	) =>
		at === 'start'
			? 0
			: point === undefined || size <= shown
				? start + size / 2
				: point
	/** Where the image starts, as a share of what is shown. Smaller than it, in the middle. */
	const offset = (point: number, shown: number, size: number) =>
		size < shown
			? (shown - size) / 2 / shown
			: -Math.max(0, Math.min(point - shown / 2, size - shown)) / shown

	return {
		left:
			offset(
				middle(
					seen.x,
					seen.width,
					shownWidth,
					click ? x + click.x : undefined,
				) - image.x,
				shownWidth,
				image.width,
			) * 100,
		top:
			offset(
				middle(
					seen.y,
					seen.height,
					shownHeight,
					click ? y + click.y : undefined,
				) - image.y,
				shownHeight,
				image.height,
			) * 100,
		width: (image.width / shownWidth) * 100,
	}
}

/** The size a frame is read at: small text still stands out. */
const READ = {
	height: 72,
	width: 104,
}
const EDGE = 10
/** How far from the background a pixel is part of something written, and not of a border. */
const STANDS_OUT = 56
/** An icon or a short word, in pixels. */
const ENOUGH = 24

/** How much is written in the frame, in pixels that stand out of its background. */
function writtenIn(
	image: HTMLImageElement,
	{ left, top, width }: Frame,
): number {
	const canvas = document.createElement('canvas')
	canvas.width = READ.width
	canvas.height = READ.height
	const context = contextOf(canvas)
	const shownWidth = (image.naturalWidth * 100) / width
	const shownHeight = shownWidth / SHAPE
	context.drawImage(
		image,
		(-left / 100) * shownWidth,
		(-top / 100) * shownHeight,
		shownWidth,
		shownHeight,
		0,
		0,
		READ.width,
		READ.height,
	)
	// A word cut by the edge says nothing.
	const { data } = context.getImageData(
		EDGE,
		EDGE,
		READ.width - EDGE * 2,
		READ.height - EDGE * 2,
	)
	const levels: number[] = []

	for (let pixel = 0; pixel < data.length; pixel += 4) {
		const green = data[pixel + 1] ?? 0

		if (
			data[pixel + 3] === 255 &&
			!isOutline(data[pixel] ?? 0, green, data[pixel + 2] ?? 0)
		) {
			levels.push(green)
		}
	}

	const background = levels.toSorted((one, other) => one - other)[
		Math.floor(levels.length / 2)
	]

	return background === undefined
		? 0
		: levels.filter((level) => Math.abs(level - background) > STANDS_OUT).length
}

/** The first look with enough written in it, or the one with the most. */
function bestLook(image: HTMLImageElement, mark: Mark, from: Look['from']) {
	let best = {
		frame: null as Frame | null,
		written: -1,
	}

	for (const item of LOOKS) {
		const frame = item.from === from ? frameOf(mark, item) : null
		const written = frame ? writtenIn(image, frame) : -1

		if (written > best.written) {
			best = {
				frame,
				written,
			}
		}

		if (written >= ENOUGH) {
			break
		}
	}

	return best
}

/** The clipping of a mark, always the same size. A note has a drawing in its place. */
export function thumbOf({ mark, round }: Entry): HTMLElement {
	const { crop, screen } = mark.screenshots
	const name = crop ?? screen
	const node = element(
		'div',
		{
			class: `thumb ${name ? mark.screen.theme : 'none'}`,
		},
		icon(mark.mark ? 'image' : 'note'),
	)

	if (!name) {
		return node
	}

	const framed = frameOf(mark) !== null
	const image = element('img', {
		attributes: {
			alt: '',
			decoding: 'async',
			loading: 'lazy',
		},
		class: framed ? 'framed' : '',
	})
	const show = (frame: Frame | null) => {
		if (frame) {
			image.style.cssText = `left:${frame.left}%;top:${frame.top}%;width:${frame.width}%`
		}

		node.classList.add('ready')
	}

	async function frameIt() {
		const near = bestLook(image, mark, 'crop')

		if (near.written >= ENOUGH || !framed || !crop || !screen) {
			show(near.frame)

			return
		}

		const whole = new Image()
		whole.src = screenshotUrl(round, screen)
		const far = await whole.decode().then(
			() => bestLook(whole, mark, 'screen'),
			() => near,
		)

		if (far.written > near.written) {
			image.src = whole.src
			show(far.frame)
		} else {
			show(near.frame)
		}
	}

	image.addEventListener('load', () => void frameIt(), {
		once: true,
	})
	image.addEventListener('error', () => {
		image.remove()
		node.classList.add('lost')
		node.title = 'The screenshot is not in the folder of the round'
	})
	image.src = screenshotUrl(round, name)
	node.append(image)

	return node
}
