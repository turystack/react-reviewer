import { expect, it } from 'vitest'

import { pageStateOf } from './page-state.js'

import type { CaseFileState } from '../case-schema.js'
import type { Mark, RoundState } from '../schema.js'

const ROUND = '2026-12-22-round-1-k2f9'
const RECT = {
	height: 10,
	width: 10,
	x: 0,
	y: 0,
}
const PLACE = {
	area_in_element: null,
	click_in_element: null,
	covers: [],
	in_document: RECT,
	in_viewport: RECT,
	mode: 'element' as const,
}

const markOf = (id: string, change: Partial<Mark> = {}): Mark => ({
	app: 'shop',
	comment: 'Closer together',
	component_files: {},
	components: [],
	created_at: '2026-12-22T10:00:00.000Z',
	element: null,
	id,
	mark: PLACE,
	messages: [],
	number: 1,
	page_title: 'Orders',
	previous_resolutions: [],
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
		crop: null,
		screen: null,
	},
	scroll: {
		containers: [],
		window: {
			x: 0,
			y: 0,
		},
	},
	status: 'open',
	url: 'http://shop.localhost/orders?tab=open',
	...change,
})

const roundOf = (
	marks: Mark[],
	change: Partial<RoundState> = {},
): RoundState => ({
	conflicts: [],
	finished_at: null,
	marks,
	mine: true,
	problems: [],
	round: ROUND,
	...change,
})

const stateOf = (rounds: RoundState[], cases: CaseFileState[] = []) =>
	pageStateOf(
		{
			rounds,
		},
		cases,
		'shop',
		'/orders',
	)

it('counts what is open and what is to check, and leaves out what was approved', () => {
	const state = stateOf([
		roundOf([
			markOf('open'),
			markOf('reopened', {
				status: 'reopened',
			}),
			markOf('resolved', {
				status: 'resolved',
			}),
			markOf('approved', {
				status: 'approved',
			}),
		]),
	])

	expect(state).toMatchObject({
		check: 1,
		open: 2,
		waiting_cases: null,
	})
	expect(state.entries.map(({ mark }) => mark.id)).toEqual([
		'open',
		'reopened',
		'resolved',
	])
})

it.each([
	[
		'of the whole page',
		{
			mark: {
				...PLACE,
				mode: 'page' as const,
			},
		},
	],
	[
		'that is a general note',
		{
			mark: null,
		},
	],
	[
		'of another screen',
		{
			url: 'http://shop.localhost/customers',
		},
	],
	[
		'with an address written wrong by hand',
		{
			url: 'orders',
		},
	],
])('counts a mark %s, and draws nothing over the page for it', (_, change) => {
	expect(
		stateOf([
			roundOf([
				markOf('001', change),
			]),
		]),
	).toMatchObject({
		entries: [],
		open: 1,
	})
})

it('names every file in conflict, of the marks and of the cases', () => {
	const fileOf = (file: string, conflict: boolean): CaseFileState => ({
		app: null,
		cases: [],
		conflict,
		feature: file,
		file,
		problems: [],
	})

	expect(
		stateOf(
			[
				roundOf([], {
					conflicts: [
						`${ROUND}/001.json`,
					],
				}),
			],
			[
				fileOf('order.json', true),
				fileOf('customer.json', false),
			],
		).conflicts,
	).toEqual([
		`${ROUND}/001.json`,
		'order.json',
	])
})

it('only a round of whoever asks, with marks in it, can be closed', () => {
	const marks = [
		markOf('001'),
	]
	const others = {
		mine: false,
	}

	expect(
		stateOf([
			roundOf(marks),
		]).can_finish,
	).toBe(true)
	expect(
		stateOf([
			roundOf([]),
			roundOf(marks, others),
		]).can_finish,
	).toBe(false)
})
