// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Entry } from './entries.js'
import { frameOf, thumbOf } from './thumb.js'

import { MarkSchema } from '../schema.js'

const RECT = {
	height: 40,
	width: 100,
	x: 300,
	y: 200,
}
const PLACE = {
	area_in_element: null,
	click_in_element: null,
	covers: [],
	in_document: RECT,
	in_viewport: RECT,
	mode: 'element',
}
const ROUND = '2026-12-22-round-1-k2f9'

const entryOf = (change: object = {}): Entry => ({
	mark: MarkSchema.parse({
		app: 'shop',
		comment: 'Closer together',
		component_files: {},
		components: [],
		created_at: '2026-12-22T10:00:00.000Z',
		element: null,
		id: '001',
		mark: PLACE,
		number: 1,
		page_title: 'Shop',
		resolution: null,
		scope: {
			type: 'here',
		},
		screen: {
			height: 900,
			locale: 'en-US',
			pixel_ratio: 1,
			theme: 'light',
			width: 1440,
		},
		screenshots: {
			crop: '001-crop.png',
			screen: '001-screen.png',
		},
		scroll: {
			containers: [],
			window: {
				x: 0,
				y: 0,
			},
		},
		status: 'open',
		url: 'http://shop.localhost/orders',
		...change,
	}),
	round: ROUND,
})

const FILES = `/@react-reviewer/files/${ROUND}`
/** A mark too wide to fit, pressed far from where it starts. */
const WIDE = {
	mark: {
		...PLACE,
		click_in_element: {
			x: 700,
			y: 20,
		},
		in_viewport: {
			...RECT,
			width: 1000,
		},
	},
}
/** The width of its crop: the mark, and a margin on each side. */
const WIDE_CROP = 1048
const INK = [
	0,
	0,
	0,
	255,
]

/** What each part of an image has written, in pixels: by its file and its left edge. */
let written: (file: string, left: number) => number
let ink: number[]
let decode: () => Promise<void>

beforeEach(() => {
	ink = INK
	written = () => 0
	decode = async () => {}
	const decodeImage = vi.fn(() => decode())
	HTMLImageElement.prototype.decode = decodeImage
	vi.spyOn(
		HTMLImageElement.prototype,
		'naturalWidth',
		'get',
	).mockImplementation(function (this: HTMLImageElement) {
		return this.src.includes('screen') ? 1440 : WIDE_CROP
	})
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
		let pixels = 0

		return {
			drawImage: (image: HTMLImageElement, left: number) => {
				pixels = written(image.src.split('/').at(-1) ?? '', Math.round(left))
			},
			getImageData: (_x: number, _y: number, width: number, height: number) => {
				const data = new Uint8ClampedArray(width * height * 4).fill(255)

				for (let pixel = 0; pixel < pixels; pixel += 1) {
					data.set(ink, pixel * 4)
				}

				return {
					data,
				}
			},
		} as never
	})
})

afterEach(() => {
	vi.restoreAllMocks()
})

async function load(change: object = {}) {
	const node = thumbOf(entryOf(change))
	const image = node.querySelector('img') as HTMLImageElement
	image.dispatchEvent(new Event('load'))
	await vi.waitFor(() => expect(node.classList.contains('ready')).toBe(true))

	return {
		file: image.getAttribute('src'),
		/** Where the part shown starts, in pixels of an image this wide. */
		leftOf: (width: number) =>
			Math.round(
				(-Number.parseFloat(image.style.left) /
					Number.parseFloat(image.style.width)) *
					width,
			),
		style: image.style,
	}
}

describe('the part it shows', () => {
	it('is where someone pressed, when something is written there', async () => {
		// Another part has more, but this one can already be read.
		written = (_, left) => (left === 652 ? 24 : 60)
		const { file, leftOf } = await load(WIDE)

		// 144 wide, around the point pressed: 1000 on the page, 724 in the crop.
		expect(leftOf(WIDE_CROP)).toBe(652)
		expect(file).toBe(`${FILES}/001-crop.png`)
	})

	it('is where the mark starts, when nothing is written around the point', async () => {
		written = (_, left) => (left === 0 ? 30 : 0)

		expect((await load(WIDE)).leftOf(WIDE_CROP)).toBeCloseTo(0)
	})

	it('is the one with the most written, when none has enough', async () => {
		written = (file, left) =>
			file === '001-crop.png' ? (left === 0 ? 9 : 5) : 7
		const { file, leftOf } = await load(WIDE)

		expect(leftOf(WIDE_CROP)).toBeCloseTo(0)
		expect(file).toBe(`${FILES}/001-crop.png`)
	})

	it('comes from the whole screen, when the crop says little', async () => {
		written = (file) => (file === '001-screen.png' ? 40 : 3)
		const { file, leftOf } = await load(WIDE)

		expect(file).toContain(`${FILES}/001-screen.png`)
		// 1.7 times a quarter of the mark, around the same point.
		expect(leftOf(1440)).toBe(Math.round(1000 - (250 * 1.7) / 2))
	})

	it('stays in the crop when the screen is not in the folder', async () => {
		written = () => 3
		decode = () => Promise.reject(new Error('EncodingError'))

		expect((await load(WIDE)).file).toBe(`${FILES}/001-crop.png`)
	})

	it.each([
		[
			'the outline of the mark',
			[
				0xc2,
				0x41,
				0x0c,
				255,
			],
		],
		[
			'what is transparent',
			[
				0,
				0,
				0,
				0,
			],
		],
		[
			'a border that is almost the background',
			[
				210,
				210,
				210,
				255,
			],
		],
	])('is not chosen by %s', async (_, pixel) => {
		ink = pixel
		written = (file) => (file === '001-crop.png' ? 84 * 52 : 0)
		const untouched = await load(WIDE)

		// Nothing counts as written anywhere: the first look stays.
		expect(untouched.leftOf(WIDE_CROP)).toBe(652)
	})
})

describe('without a crop', () => {
	const screenshots = {
		crop: null,
		screen: '001-screen.png',
	}

	it('shows the place on the screenshot of the screen', async () => {
		const { file, leftOf } = await load({
			screenshots,
		})

		expect(file).toBe(`${FILES}/001-screen.png`)
		// 192 wide, around 350: the middle of the mark.
		expect(leftOf(1440)).toBe(254)
	})

	it('shows a mark of the whole page as the image comes', async () => {
		const { style } = await load({
			mark: {
				...PLACE,
				mode: 'page',
			},
			screenshots,
		})

		expect(style.cssText).toBe('')
	})
})

it('a mark out of the screenshot has no part to show', () => {
	expect(
		frameOf(
			entryOf({
				mark: {
					...PLACE,
					in_viewport: {
						...RECT,
						y: 2000,
					},
				},
			}).mark,
		),
	).toBeNull()
})

it('a crop lower than the thumbnail sits in the middle of it', () => {
	const frame = frameOf(
		entryOf({
			mark: {
				...PLACE,
				in_viewport: {
					...RECT,
					height: 10,
				},
			},
		}).mark,
	)
	const shown = 124 / (104 / 72)

	// 58 high, in a frame as wide as the mark and one margin.
	expect(frame?.top).toBeCloseTo(((shown - 58) / 2 / shown) * 100)
	expect(frame?.width).toBeCloseTo((148 / 124) * 100)
})

it('a note has a drawing in the place of the image', () => {
	const node = thumbOf(
		entryOf({
			mark: null,
			screenshots: {
				crop: null,
				screen: null,
			},
		}),
	)

	expect(node.className).toBe('thumb none')
	expect(node.querySelector('img')).toBeNull()
	expect(node.querySelector('svg')).not.toBeNull()
})

it('an image that is not in the folder gives its place back to the drawing', () => {
	const node = thumbOf(entryOf())
	node.querySelector('img')?.dispatchEvent(new Event('error'))

	expect(node.querySelector('img')).toBeNull()
	expect(node.classList.contains('lost')).toBe(true)
	expect(node.title).toBe('The screenshot is not in the folder of the round')
})
