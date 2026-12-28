import { expect, it } from 'vitest'

import {
	conflictsLabel,
	designLabel,
	marksCount,
	roundLabel,
	targetLabel,
} from './words.js'

const AREA = {
	covers: [],
	mode: 'area' as const,
}
const ELEMENT = {
	covers: [],
	mode: 'element' as const,
}

it.each([
	[
		0,
		'No marks',
	],
	[
		1,
		'1 mark',
	],
	[
		2,
		'2 marks',
	],
])('counts %i as "%s"', (count, label) => {
	expect(marksCount(count)).toBe(label)
})

it('names the files in conflict, up to three', () => {
	expect(
		conflictsLabel([
			'a.json',
		]),
	).toBe(
		'a.json has a merge conflict. What is in it comes back once it is solved.',
	)
	expect(
		conflictsLabel([
			'a.json',
			'b.json',
			'c.json',
		]),
	).toMatch(/^3 files have a merge conflict: a\.json, b\.json, c\.json\. /u)
	expect(
		conflictsLabel([
			'a.json',
			'b.json',
			'c.json',
			'd.json',
			'e.json',
		]),
	).toMatch(
		/^5 files have a merge conflict: a\.json, b\.json, c\.json and 2 more\. /u,
	)
})

it.each([
	[
		'General note',
		{
			element: null,
			mark: null,
		},
	],
	[
		'Whole page',
		{
			element: null,
			mark: {
				covers: [],
				mode: 'page' as const,
			},
		},
	],
	[
		'Area of the screen',
		{
			element: null,
			mark: AREA,
		},
	],
	[
		'Area with “Total”',
		{
			element: null,
			mark: {
				...AREA,
				covers: [
					'Total',
					'Deliver',
				],
			},
		},
	],
	[
		'Button “Deliver”',
		{
			element: {
				name: 'Deliver',
				role: 'button',
				text: 'Deliver now',
			},
			mark: ELEMENT,
		},
	],
	[
		'“Deliver now”',
		{
			element: {
				name: '',
				role: 'generic',
				text: 'Deliver now',
			},
			mark: ELEMENT,
		},
	],
	[
		'Image',
		{
			element: {
				name: '',
				role: 'img',
				text: '',
			},
			mark: ELEMENT,
		},
	],
	[
		'Element',
		{
			element: null,
			mark: ELEMENT,
		},
	],
])('says what was marked: %s', (label, mark) => {
	expect(targetLabel(mark)).toBe(label)
})

it('cuts a long text, without a space before the dots', () => {
	const labelOf = (text: string) =>
		targetLabel({
			element: {
				name: text,
				role: 'generic',
				text: '',
			},
			mark: ELEMENT,
		})

	expect(labelOf('a'.repeat(44))).toBe(`“${'a'.repeat(44)}”`)
	expect(labelOf('a'.repeat(45))).toBe(`“${'a'.repeat(43)}…”`)
	expect(labelOf(`${'a'.repeat(42)} and more`)).toBe(`“${'a'.repeat(42)}…”`)
})

it('says how the Design had the app, as far as it is known', () => {
	const url = 'http://blueprint.localhost/design'

	expect(
		designLabel({
			scenarios: {},
			url,
		}),
	).toBe('Made in the Design')
	expect(
		designLabel({
			scenarios: {
				getOrder: 'error',
				listOrders: 'empty',
			},
			session: 'owner',
			url,
		}),
	).toBe(
		'Made in the Design (owner session, getOrder: error, listOrders: empty)',
	)
})

it.each([
	[
		'2026-12-22-round-3-k2f9',
		'Round 3 · Dec 22',
	],
	[
		'2026-12-01-rodada-12',
		'Round 12 · Dec 1',
	],
	[
		'loose-folder',
		'loose-folder',
	],
])('the round %s is "%s"', (round, label) => {
	expect(roundLabel(round)).toBe(label)
})
