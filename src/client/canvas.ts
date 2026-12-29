import { intersection } from './geometry.js'

import type { Rect } from '../schema.js'

/** What a crop shows around the mark, on each side. */
export const CROP_MARGIN = 24
const MARK_COLOR = '#1c8235'
const MARK_CHANNELS = [
	0x1c,
	0x82,
	0x35,
]

/** The outline drawn on a screenshot, also where it blends with the page. */
export const isOutline = (...channels: number[]) =>
	channels.every(
		(value, index) => Math.abs(value - (MARK_CHANNELS[index] ?? 0)) < 48,
	)
/** What goes to the repository: easy to read, and a small part of a PNG. */
const SAVED_WIDTH = 1728
const SAVED_QUALITY = 0.8

export type Print = {
	canvas: HTMLCanvasElement
	/** Pixels of the screenshot for each pixel of the screen. */
	ratio: number
}

export function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
	const context = canvas.getContext('2d')

	if (!context) {
		throw new Error('The browser did not let the screenshot be drawn.')
	}

	return context
}

function isTransparent(color: string): boolean {
	return color === 'transparent' || /[,/]\s*0\s*\)$/u.test(color)
}

export function pageBackground(): string {
	for (const element of [
		document.body,
		document.documentElement,
	]) {
		const color = getComputedStyle(element).backgroundColor

		if (!isTransparent(color)) {
			return color
		}
	}

	return '#ffffff'
}

/** WebP; a browser that cannot write it gives a PNG. */
function toSaved(canvas: HTMLCanvasElement): string {
	const scale = Math.min(1, SAVED_WIDTH / canvas.width)

	if (scale === 1) {
		return canvas.toDataURL('image/webp', SAVED_QUALITY)
	}

	const output = document.createElement('canvas')
	output.width = SAVED_WIDTH
	output.height = Math.max(1, Math.round(canvas.height * scale))
	const context = contextOf(output)
	context.imageSmoothingQuality = 'high'
	context.drawImage(canvas, 0, 0, output.width, output.height)

	return output.toDataURL('image/webp', SAVED_QUALITY)
}

/** The screen with the mark outlined and, for a component scope, its equals. */
export function drawMark(
	{ canvas, ratio }: Print,
	mark: Rect | null,
	matches: Rect[] = [],
): string {
	const output = document.createElement('canvas')
	output.width = canvas.width
	output.height = canvas.height
	const context = contextOf(output)
	context.drawImage(canvas, 0, 0)
	context.scale(ratio, ratio)
	context.strokeStyle = MARK_COLOR

	for (const { height, width, x, y } of matches) {
		context.lineWidth = 2
		context.setLineDash([
			5,
			4,
		])
		context.strokeRect(x - 2, y - 2, width + 4, height + 4)
	}

	if (mark) {
		context.setLineDash([])
		context.lineWidth = 3
		context.strokeRect(mark.x - 3, mark.y - 3, mark.width + 6, mark.height + 6)
	}

	return toSaved(output)
}

/** Only the marked part, with a margin and without the outline on top. */
export function crop(
	{ canvas, ratio }: Print,
	{ height, width, x, y }: Rect,
): string | null {
	const part = intersection(
		{
			height: height + CROP_MARGIN * 2,
			width: width + CROP_MARGIN * 2,
			x: x - CROP_MARGIN,
			y: y - CROP_MARGIN,
		},
		{
			height: canvas.height / ratio,
			width: canvas.width / ratio,
			x: 0,
			y: 0,
		},
	)

	if (!part) {
		return null
	}

	const output = document.createElement('canvas')
	output.width = Math.max(1, Math.round(part.width * ratio))
	output.height = Math.max(1, Math.round(part.height * ratio))
	contextOf(output).drawImage(
		canvas,
		part.x * ratio,
		part.y * ratio,
		part.width * ratio,
		part.height * ratio,
		0,
		0,
		output.width,
		output.height,
	)

	return toSaved(output)
}

export function printToText({ canvas }: Print): string {
	return canvas.toDataURL('image/png')
}

export async function printFromText(
	text: string,
	ratio: number,
): Promise<Print> {
	const image = new Image()
	image.src = text
	await image.decode()
	const canvas = document.createElement('canvas')
	canvas.width = image.naturalWidth
	canvas.height = image.naturalHeight
	contextOf(canvas).drawImage(image, 0, 0)

	return {
		canvas,
		ratio,
	}
}
