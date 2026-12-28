// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

import type { Entry } from './entries.js'
import { markerSpot } from './place.js'
import { screensOf, search } from './screens.js'
import { talkAbout } from './talk.js'
import { frameOf } from './thumb.js'
import { whenLabel } from './words.js'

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

const markOf = (change: object = {}) =>
	MarkSchema.parse({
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
			pixel_ratio: 2,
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
	})

const entryOf = (number: number, change: object = {}): Entry => ({
	mark: markOf({
		number,
		...change,
	}),
	round: '2026-12-22-round-1',
})

const at = (path: string, page_title = 'Shop') => ({
	page_title,
	url: `http://shop.localhost${path}`,
})

const HERE = {
	app: 'shop',
	path: '/members',
}

const titlesOf = (entries: Entry[]) =>
	screensOf(entries, entries, HERE).map(({ title }) => title)

afterEach(() => {
	vi.unstubAllGlobals()
})

it('groups by screen: the one on view, the notes, then the others as they come', () => {
	const entries = [
		entryOf(1, at('/service-requests')),
		entryOf(2, at('/members')),
		entryOf(3, {
			mark: null,
			scope: {
				type: 'general',
			},
		}),
		entryOf(4, at('/service-requests')),
	]

	expect(
		screensOf(entries, entries, HERE).map(({ entries: marks, title }) => [
			title,
			...marks.map(({ mark }) => mark.number),
		]),
	).toEqual([
		[
			'Members',
			2,
		],
		[
			'General notes',
			3,
		],
		[
			'Service requests',
			1,
			4,
		],
	])
})

it('names a screen by its title, or by its route when the title never changes', () => {
	expect(
		titlesOf([
			entryOf(1, at('/a', 'Orders · Shop')),
			entryOf(2, at('/b', 'Refunds · Shop')),
			entryOf(3, at('/c', 'Shop')),
		]),
	).toEqual([
		'Orders',
		'Refunds',
		'C',
	])
	expect(
		titlesOf([
			entryOf(1, at('/')),
			entryOf(2, at('/events/new')),
			entryOf(3, at('/catalog/prd_8Kq')),
		]),
	).toEqual([
		'Home',
		'Events, new',
		'Catalog, detail',
	])
	expect(
		titlesOf([
			entryOf(1),
		]),
	).toEqual([
		'Shop',
	])
})

it('finds by number or by words, whatever the accents and the case', () => {
	const entries = [
		entryOf(12, {
			comment: 'Botão de situação',
		}),
		entryOf(31, {
			messages: [
				{
					author: 'agent',
					text: 'Which total?',
				},
			],
		}),
	]
	const found = (query: string) =>
		search(entries, query).map(({ mark }) => mark.number)

	expect(found('')).toEqual([
		12,
		31,
	])
	expect(found('12')).toEqual([
		12,
	])
	expect(found('#31')).toEqual([
		31,
	])
	expect(found('SITUACAO botao')).toEqual([
		12,
	])
	expect(found('total')).toEqual([
		31,
	])
	expect(found('botao total')).toEqual([])
})

it('puts the conversation in order, with every attempt', () => {
	const said = talkAbout(
		markOf({
			messages: [
				{
					author: 'owner',
					created_at: '2026-12-22T12:00:00Z',
					text: 'Still tight',
				},
			],
			previous_resolutions: [
				{
					resolved_at: '2026-12-22T11:00:00Z',
					summary: 'Closer',
				},
			],
			resolution: {
				summary: 'Closer still',
			},
		}),
	)

	expect(said.map(({ text, who }) => `${who}: ${text}`)).toEqual([
		'agent: Closer',
		'person: Still tight',
		'agent: Closer still',
	])
})

it('says the day in few words', () => {
	const now = new Date(2026, 11, 23, 9)
	const say = (
		...date: [
			number,
			number,
			number,
			number?,
		]
	) =>
		whenLabel(
			new Date(
				...(date as [
					number,
					number,
					number,
				]),
			).toISOString(),
			now,
		)

	expect(say(2026, 11, 23, 1)).toBe('Today')
	expect(say(2026, 11, 22, 23)).toBe('Yesterday')
	expect(say(2026, 10, 5)).toBe('Nov 5')
	expect(say(2025, 10, 5)).toBe('Nov 5, 2025')
	expect(whenLabel('not a date', now)).toBe('')
})

it('frames a small mark whole, and a wide one around the point pressed', () => {
	/** The point of the page in the middle of the thumbnail; the crop starts at 276. */
	const middleOf = (change: object, width: number) => {
		const frame = frameOf(markOf(change))

		return frame && 276 + ((50 - frame.left) / frame.width) * width
	}

	expect(middleOf({}, 148)).toBeCloseTo(350)
	expect(
		middleOf(
			{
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
			},
			1048,
		),
	).toBeCloseTo(1000)
	// A screenshot of the page comes whole.
	expect(
		frameOf(
			markOf({
				mark: {
					...PLACE,
					mode: 'page',
				},
			}),
		),
	).toBeNull()
})

it('a number the window would cut goes along the mark, off its text and the others', () => {
	const host = document.createElement('div')
	const button = document.createElement('button')
	vi.stubGlobal('innerWidth', 1000)
	document.elementsFromPoint = (x) => [
		x > 900 ? button : document.body,
	]
	const banner = {
		height: 40,
		width: 1000,
		x: 0,
		y: 0,
	}
	const first = markerSpot(banner, 24, [], host)

	expect(first.x + first.width).toBeLessThanOrEqual(900)
	expect(first).toMatchObject({
		y: 8,
	})
	const second = markerSpot(
		banner,
		24,
		[
			first,
		],
		host,
	)
	expect(second.x + second.width).toBeLessThanOrEqual(first.x)

	// Away from the edges it stays on the corner, half outside.
	expect(markerSpot(RECT, 24, [], host)).toMatchObject({
		x: 288,
		y: 188,
	})
})
