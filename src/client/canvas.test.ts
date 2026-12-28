// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	contextOf,
	crop,
	drawMark,
	isOutline,
	pageBackground,
	printFromText,
	printToText,
} from './canvas.js'

type Drawing = {
	canvas: HTMLCanvasElement
	/** Each outline, with the line it was drawn with. */
	outlines: {
		dash: number[]
		rect: number[]
		width: number
	}[]
	drawImage: ReturnType<typeof vi.fn>
	scale: ReturnType<typeof vi.fn>
}

let drawings: Drawing[]

/** jsdom does not draw: each canvas writes down what it was asked for. */
beforeEach(() => {
	drawings = []
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
		function (this: HTMLCanvasElement) {
			const drawing: Drawing = {
				canvas: this,
				drawImage: vi.fn(),
				outlines: [],
				scale: vi.fn(),
			}
			drawings.push(drawing)
			let dash: number[] = []
			const context = {
				drawImage: drawing.drawImage,
				lineWidth: 1,
				scale: drawing.scale,
				setLineDash: (next: number[]) => {
					dash = next
				},
				strokeRect: (...rect: number[]) =>
					drawing.outlines.push({
						dash,
						rect,
						width: context.lineWidth,
					}),
			}

			return context as unknown as CanvasRenderingContext2D
		} as never,
	)
	vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(
		function (this: HTMLCanvasElement, type, quality) {
			return `${type} ${quality ?? ''} ${this.width}x${this.height}`
		},
	)
})

afterEach(() => {
	document.body.removeAttribute('style')
	document.documentElement.removeAttribute('style')
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

function print(width: number, height: number, ratio = 1) {
	const canvas = document.createElement('canvas')
	canvas.width = width
	canvas.height = height

	return {
		canvas,
		ratio,
	}
}

const rect = (x: number, y: number, width: number, height: number) => ({
	height,
	width,
	x,
	y,
})

it('knows the color of the outline, also where it blends with the page', () => {
	expect(isOutline(0xc2, 0x41, 0x0c)).toBe(true)
	expect(isOutline(0xd0, 0x60, 0x30)).toBe(true)
	expect(isOutline(0xff, 0xff, 0xff)).toBe(false)
	expect(isOutline(0xc2, 0x41, 0xff)).toBe(false)
})

it('says when the browser does not let it draw', () => {
	vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null)

	expect(() => contextOf(document.createElement('canvas'))).toThrow(
		'The browser did not let the screenshot be drawn.',
	)
})

it('takes the background one sees: of the body, of the page, or white', () => {
	expect(pageBackground()).toBe('#ffffff')
	document.documentElement.style.backgroundColor = 'rgb(10, 20, 30)'
	expect(pageBackground()).toBe('rgb(10, 20, 30)')
	document.body.style.backgroundColor = 'rgba(1, 2, 3, 0)'
	expect(pageBackground()).toBe('rgb(10, 20, 30)')
	document.body.style.backgroundColor = 'rgb(1, 2, 3)'
	expect(pageBackground()).toBe('rgb(1, 2, 3)')
})

describe('the screen with the mark', () => {
	it('outlines the mark outside of it, and its equals with a dashed line', () => {
		const source = print(1600, 900, 2)
		const saved = drawMark(source, rect(10, 20, 100, 50), [
			rect(200, 20, 100, 50),
		])

		expect(saved).toBe('image/webp 0.8 1600x900')
		const [drawing] = drawings
		expect(drawing?.drawImage).toHaveBeenCalledWith(source.canvas, 0, 0)
		expect(drawing?.scale).toHaveBeenCalledWith(2, 2)
		expect(drawing?.outlines).toEqual([
			{
				dash: [
					5,
					4,
				],
				rect: [
					198,
					18,
					104,
					54,
				],
				width: 2,
			},
			{
				dash: [],
				rect: [
					7,
					17,
					106,
					56,
				],
				width: 3,
			},
		])
	})

	it('is saved smaller when it is wider than what goes to the repository', () => {
		expect(drawMark(print(3456, 2000), null)).toBe('image/webp 0.8 1728x1000')
		const [drawing, smaller] = drawings
		expect(drawing?.outlines).toEqual([])
		expect(smaller?.drawImage).toHaveBeenCalledWith(
			drawing?.canvas,
			0,
			0,
			1728,
			1000,
		)
	})
})

describe('the crop', () => {
	it('has a margin around the mark, in pixels of the screenshot', () => {
		const source = print(2000, 1200, 2)

		expect(crop(source, rect(100, 100, 50, 20))).toBe('image/webp 0.8 196x136')
		expect(drawings[0]?.drawImage).toHaveBeenCalledWith(
			source.canvas,
			152,
			152,
			196,
			136,
			0,
			0,
			196,
			136,
		)
	})

	it('ends at the edge of the screen', () => {
		expect(crop(print(1000, 600), rect(0, 0, 50, 20))).toBe(
			'image/webp 0.8 74x44',
		)
	})

	it('is none for a mark out of the screen', () => {
		expect(crop(print(1000, 600), rect(0, 5000, 50, 20))).toBeNull()
	})
})

it('goes to text and back, with the ratio it had', async () => {
	const decode = vi.fn(async () => {})
	const images: {
		src: string
	}[] = []
	vi.stubGlobal(
		'Image',
		class {
			decode = decode
			naturalHeight = 600
			naturalWidth = 800
			src = ''

			constructor() {
				images.push(this)
			}
		},
	)

	expect(printToText(print(800, 600))).toBe('image/png  800x600')
	const { canvas, ratio } = await printFromText('data:image/png;base64,AA', 2)
	const [image] = images
	expect(image?.src).toBe('data:image/png;base64,AA')
	expect(decode).toHaveBeenCalledOnce()
	expect([
		canvas.width,
		canvas.height,
		ratio,
	]).toEqual([
		800,
		600,
		2,
	])
	expect(drawings.at(-1)?.drawImage).toHaveBeenCalledWith(image, 0, 0)
})
