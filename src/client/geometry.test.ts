// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	intersection,
	isUncovered,
	rounded,
	union,
	viewport,
	visiblePart,
} from './geometry.js'

const rect = (x: number, y: number, width: number, height: number) => ({
	height,
	width,
	x,
	y,
})

/** jsdom has no layout: each element says its own, as `x y width height`. */
beforeEach(() => {
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
		function (this: Element) {
			const [x, y, width, height] = (this.getAttribute('data-rect') ?? '')
				.split(' ')
				.map(Number)

			return new DOMRect(x, y, width, height)
		},
	)
})

afterEach(() => {
	document.body.innerHTML = ''
	document.body.removeAttribute('style')
	vi.restoreAllMocks()
})

function page(html: string) {
	document.body.innerHTML = html

	return document.querySelector('[data-target]') as Element
}

describe('rectangles', () => {
	it('rounds to whole pixels', () => {
		expect(rounded(rect(1.4, 2.6, 10.5, 3.2))).toEqual(rect(1, 3, 11, 3))
	})

	it('crosses two, or says they only touch', () => {
		expect(intersection(rect(0, 0, 10, 10), rect(4, 6, 20, 20))).toEqual(
			rect(4, 6, 6, 4),
		)
		expect(intersection(rect(0, 0, 10, 10), rect(10, 0, 5, 5))).toBeNull()
		expect(intersection(rect(0, 0, 10, 10), rect(0, 30, 5, 5))).toBeNull()
	})

	it('joins the ones with a size', () => {
		expect(
			union([
				rect(10, 20, 30, 40),
				rect(0, 0, 0, 50),
				rect(5, 50, 10, 30),
			]),
		).toEqual(rect(5, 20, 35, 60))
		expect(
			union([
				rect(0, 0, 0, 50),
			]),
		).toBeNull()
	})
})

describe('the visible part', () => {
	it('ends at the window', () => {
		const target = page('<p data-target data-rect="-20 -10 100 50"></p>')

		expect(visiblePart(target)).toEqual(rect(0, 0, 80, 40))
		expect(
			visiblePart(target, rect(0, viewport().height + 1, 10, 10)),
		).toBeNull()
	})

	it('ends at the panel that scrolls, not at one that lets it out', () => {
		const inside = (style: string) =>
			page(
				`<div data-rect="0 0 50 30" style="${style}"><p data-target data-rect="10 10 100 50"></p></div>`,
			)

		expect(visiblePart(inside('overflow-x: auto; overflow-y: auto'))).toEqual(
			rect(10, 10, 40, 20),
		)
		expect(
			visiblePart(inside('overflow-x: visible; overflow-y: visible')),
		).toEqual(rect(10, 10, 100, 50))
	})

	it('is none when it was scrolled out of its panel', () => {
		const target = page(
			'<div data-rect="0 0 50 30" style="overflow-x: hidden; overflow-y: hidden"><p data-target data-rect="0 200 40 10"></p></div>',
		)

		expect(visiblePart(target)).toBeNull()
	})

	it('of what is fixed is not cut by the panels around', () => {
		const target = page(
			'<div data-rect="0 0 50 30" style="overflow-x: hidden; overflow-y: hidden"><div style="position: fixed" data-rect="0 0 500 500"><p data-target data-rect="10 10 100 50"></p></div></div>',
		)

		expect(visiblePart(target)).toEqual(rect(10, 10, 100, 50))
	})

	it('does not count the overflow of the body, which is the window', () => {
		document.body.style.overflowX = 'hidden'
		const target = page('<p data-target data-rect="10 10 100 50"></p>')

		expect(visiblePart(target)).toEqual(rect(10, 10, 100, 50))
	})
})

describe('what is on top', () => {
	it('is uncovered while one of its spots shows, looking through the bar', () => {
		const target = page(
			'<section><button data-target><b></b></button><aside></aside></section><i></i>',
		)
		const host = document.querySelector('i') as Element
		const cover = document.querySelector('aside') as Element
		const hits = vi.fn((x: number, _: number) =>
			x > 90
				? [
						host,
						target.firstElementChild as Element,
					]
				: [
						host,
						cover,
					],
		)
		document.elementsFromPoint = hits
		const part = rect(0, 0, 100, 20)

		expect(isUncovered(target, part, host)).toBe(true)
		expect(hits.mock.calls[0]).toEqual([
			50,
			10,
		])

		hits.mockReturnValue([
			host,
			cover,
		])
		expect(isUncovered(target, part, host)).toBe(false)

		hits.mockReturnValue([])
		expect(isUncovered(target, part, host)).toBe(false)
	})
})
