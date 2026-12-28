// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import {
	markerSpot,
	otherSideIsClear,
	readPlace,
	spotFor,
	writePlace,
} from './place.js'

import { POSITIONS } from '../positions.js'

const BAR = {
	height: 40,
	width: 500,
}

beforeEach(() => {
	vi.stubGlobal('innerWidth', 1440)
	vi.stubGlobal('innerHeight', 900)
})

afterEach(() => {
	document.body.innerHTML = ''
	localStorage.clear()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

it('sits at each of the five positions, inside the window', () => {
	expect(
		POSITIONS.map((position) => {
			const { x, y } = spotFor(position, BAR)

			return [
				position,
				x,
				y,
			]
		}),
	).toEqual([
		[
			'top-left',
			8,
			8,
		],
		[
			'top-right',
			932,
			8,
		],
		[
			'bottom-left',
			8,
			852,
		],
		[
			'bottom',
			470,
			852,
		],
		[
			'bottom-right',
			932,
			852,
		],
	])
})

it('moves to another position rather than cover a button of an open dialog', () => {
	document.body.innerHTML = '<div role="dialog"><button>Save</button></div>'
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
		new DOMRect(700, 850, 80, 30),
	)

	expect(spotFor('bottom', BAR)).toMatchObject({
		x: 8,
		y: 8,
	})
	expect(spotFor('bottom-left', BAR)).toMatchObject({
		x: 8,
		y: 852,
	})
})

it('remembers the choice, and leaves the default to the project until there is one', () => {
	expect(readPlace()).toEqual({
		folded: false,
		position: null,
	})
	writePlace({
		folded: true,
		position: 'top-right',
	})
	expect(readPlace()).toEqual({
		folded: true,
		position: 'top-right',
	})
})

it('reads a place kept by an earlier version, which had free coordinates', () => {
	localStorage.setItem(
		'react-reviewer:place',
		'{"folded":true,"x":0.2,"y":0.9}',
	)

	expect(readPlace()).toEqual({
		folded: true,
		position: null,
	})
})

it.each([
	[
		'covered here, free on the other side',
		960,
		480,
		true,
	],
	[
		'free here',
		0,
		480,
		false,
	],
	[
		'covered on both sides',
		0,
		1440,
		false,
	],
])('leaves a dialog in sight: %s', (_, x, width, expected) => {
	document.body.innerHTML = '<div role="dialog">Order 8</div>'
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
		new DOMRect(x, 0, width, 900),
	)

	expect(
		otherSideIsClear({
			height: 800,
			width: 420,
			x: 1012,
			y: 8,
		}),
	).toBe(expected)
})

it('goes on without a place kept, when the browser refuses or what it kept is broken', () => {
	const none = {
		folded: false,
		position: null,
	}
	localStorage.setItem('react-reviewer:place', '{"folded":')
	expect(readPlace()).toEqual(none)

	localStorage.clear()
	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
		throw new Error('QuotaExceededError')
	})
	writePlace({
		folded: true,
		position: 'top-left',
	})
	expect(readPlace()).toEqual(none)
})

it('stays where it was chosen when every position covers a button of the dialog', () => {
	document.body.innerHTML = '<div role="dialog"><button>Save</button></div>'
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
		new DOMRect(0, 0, 1440, 900),
	)

	expect(spotFor('bottom', BAR)).toMatchObject({
		x: 470,
		y: 852,
	})
})

it('leaves in sight another part of the bar too, while it is on the page', () => {
	const card = document.createElement('div')
	card.getBoundingClientRect = () => new DOMRect(1012, 0, 420, 900)
	const place = {
		height: 800,
		width: 420,
		x: 1012,
		y: 8,
	}

	expect(otherSideIsClear(place, card)).toBe(false)
	document.body.append(card)
	expect(otherSideIsClear(place, card)).toBe(true)
})

const HOST = document.createElement('div')
const BANNER = {
	height: 40,
	width: 1440,
	x: 0,
	y: 0,
}

it('the number of a banner goes past the text that is under it, and not past blank space', () => {
	const banner = document.createElement('div')
	banner.append('  ', 'Free delivery today', document.createElement('i'))
	document.elementsFromPoint = () => [
		HOST,
		banner,
	]
	vi.spyOn(document, 'createRange').mockImplementation(() => {
		let text = ''

		return {
			getClientRects: () =>
				text === 'Free delivery today'
					? [
							new DOMRect(1300, 0, 140, 40),
						]
					: [
							new DOMRect(0, 0, 1440, 40),
						],
			selectNodeContents: (node: Node) => {
				text = node.textContent ?? ''
			},
		} as never
	})

	// From the right, 28 at a time: the first spot that ends before 1300.
	expect(markerSpot(BANNER, 24, [], HOST)).toEqual({
		height: 24,
		width: 24,
		x: 1272,
		y: 8,
	})
})

it('a banner with no free spot has its number in the corner, inside the window', () => {
	document.elementsFromPoint = () => [
		document.createElement('button'),
	]

	expect(markerSpot(BANNER, 24, [], HOST)).toMatchObject({
		x: 2,
		y: 2,
	})
})

it('two marks in the same corner have their numbers side by side', () => {
	const part = {
		height: 40,
		width: 100,
		x: 300,
		y: 200,
	}
	const first = markerSpot(part, 24, [], HOST)
	const second = markerSpot(
		part,
		24,
		[
			first,
		],
		HOST,
	)

	expect(first.x).toBe(288)
	expect(second).toEqual({
		...first,
		x: 314,
	})
})

it('a mark at the far end of the window keeps its number inside', () => {
	expect(
		markerSpot(
			{
				height: 40,
				width: 100,
				x: 1435,
				y: 895,
			},
			24,
			[],
			HOST,
		),
	).toMatchObject({
		x: 1414,
		y: 874,
	})
})
