// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

import { badgeOf, type CardView, cardOf } from './card.js'
import { handlersOf } from './dom.js'

import { type Mark, MarkSchema } from '../schema.js'

const ROUND = '2026-12-22-round-3'
const RECT = {
	height: 10,
	width: 10,
	x: 0,
	y: 0,
}

const markOf = (change: object = {}): Mark =>
	MarkSchema.parse({
		app: 'shop',
		comment: 'This button should be blue',
		component_files: {},
		components: [],
		created_at: '2026-12-22T10:00:00.000Z',
		element: null,
		id: '007',
		mark: {
			area_in_element: null,
			click_in_element: null,
			covers: [],
			in_document: RECT,
			in_viewport: RECT,
			mode: 'area',
		},
		number: 7,
		page_title: 'Orders',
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
			screen: '007-screen.webp',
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

function card(change: object = {}, view: Partial<CardView> = {}) {
	const hooks = {
		onCompare: vi.fn(),
		onDelete: vi.fn(),
		onEdit: vi.fn(),
		onJump: vi.fn(),
		onReply: vi.fn(),
		onText: vi.fn(),
		onToggle: vi.fn(),
	}
	const entry = {
		mark: markOf(change),
		round: ROUND,
	}
	const node = cardOf(
		entry,
		{
			confirming: false,
			current: false,
			missing: null,
			open: false,
			reply: '',
			...view,
		},
		hooks,
	)
	const find = (name: string) =>
		node.querySelector<HTMLElement>(`[data-key="${name}:${ROUND}/007"]`)

	return {
		entry,
		find,
		hooks,
		node,
		press: (name: string) =>
			handlersOf(find(name) as Element)?.click?.(new MouseEvent('click')),
	}
}

describe('the number of a mark', () => {
	it.each([
		[
			'open',
			'badge',
			false,
		],
		[
			'reopened',
			'badge',
			true,
		],
		[
			'resolved',
			'badge check',
			false,
		],
		[
			'approved',
			'badge approved',
			true,
		],
	] as const)('%s, by color and by a drawing', (status, className, drawn) => {
		const badge = badgeOf({
			number: 7,
			status,
		})

		expect(badge.className).toBe(className)
		expect(badge.querySelector('svg') !== null).toBe(drawn)
	})
})

describe('what can be done', () => {
	it('edits a mark still open, by its number', () => {
		const { entry, find, hooks, press } = card()

		expect(find('edit')?.getAttribute('aria-label')).toBe('Edit mark 7')
		expect(find('compare')).toBeNull()
		press('edit')
		expect(hooks.onEdit).toHaveBeenCalledExactlyOnceWith(entry)
	})

	it('compares again one that was approved, and does not edit it', () => {
		const { entry, find, hooks, press } = card({
			status: 'approved',
		})

		expect(find('edit')).toBeNull()
		expect(find('compare')?.textContent).toBe('Before and after')
		press('compare')
		expect(hooks.onCompare).toHaveBeenCalledExactlyOnceWith(entry)
	})
})

describe('the place of a mark', () => {
	it('is where the whole card goes', () => {
		const { find, node } = card(
			{},
			{
				current: true,
			},
		)

		expect(find('jump')?.getAttribute('aria-label')).toBe(
			'Go to it: This button should be blue',
		)
		expect(node.getAttribute('aria-current')).toBe('true')
		expect(node.classList.contains('focused')).toBe(true)
	})

	it('a note has none: the card opens the details, out of the way of Tab', () => {
		const { find, hooks, node, press } = card({
			mark: null,
			scope: {
				type: 'general',
			},
		})

		expect(find('jump')).toBeNull()
		expect(find('cover')?.tabIndex).toBe(-1)
		expect(node.querySelector('.meta .what')).toBeNull()
		press('cover')
		expect(hooks.onToggle).toHaveBeenCalledOnce()
	})
})

describe('the details', () => {
	it('say where it reaches, who made it, and how the Design had the app', () => {
		const { node } = card(
			{
				created_by: 'Ana Lopes',
				design: {
					scenarios: {},
					session: 'mocked',
					url: 'http://blueprint.localhost/design',
				},
				scope: {
					component: 'OrderTable',
					matches_on_page: 3,
					type: 'component',
				},
			},
			{
				open: true,
			},
		)

		expect(node.querySelector('.meta .what')?.textContent).toBe(
			'Every OrderTable',
		)
		expect(node.querySelector('.meta .by')?.textContent).toBe('Ana')
		expect(
			[
				...node.querySelectorAll('.facts span'),
			].map(({ textContent }) => textContent),
		).toEqual([
			'Area of the screen',
			'Everywhere OrderTable is used',
			'Round 3 · Dec 22',
			'Ana Lopes',
			'Made in the Design (mocked session)',
		])
	})

	it('show how the screen was when its place is gone', () => {
		const missing = 'This place is not on the screen now.'
		const { node } = card(
			{},
			{
				missing,
				open: true,
			},
		)

		expect(node.querySelector('.more .error')?.textContent).toBe(missing)
		expect(node.querySelector('.more img')?.getAttribute('src')).toBe(
			`/@react-reviewer/files/${ROUND}/007-screen.webp`,
		)

		const { node: withoutScreenshot } = card(
			{
				screenshots: {
					crop: null,
					screen: null,
				},
			},
			{
				missing,
				open: true,
			},
		)
		expect(withoutScreenshot.querySelector('.more .error')).not.toBeNull()
		expect(withoutScreenshot.querySelector('.more img')).toBeNull()
	})
})

it('a question from the agent takes a reply, kept while it is typed', () => {
	const { entry, hooks, node, press } = card(
		{
			messages: [
				{
					author: 'agent',
					text: 'Which blue?',
				},
			],
			status: 'reopened',
		},
		{
			open: true,
			reply: 'The one',
		},
	)
	const field = node.querySelector('textarea') as HTMLTextAreaElement
	expect(field.value).toBe('The one')
	expect(field.getAttribute('aria-label')).toBe('Reply to mark 7')

	field.value = 'The one of the logo'
	handlersOf(field)?.input?.(new InputEvent('input'))
	expect(hooks.onText).toHaveBeenCalledExactlyOnceWith(
		`reply:${ROUND}/007`,
		'The one of the logo',
	)
	press('send')
	expect(hooks.onReply).toHaveBeenCalledExactlyOnceWith(entry)

	// The answer was given: nothing else is due.
	expect(
		card(
			{
				messages: [
					{
						author: 'agent',
						text: 'Which blue?',
					},
					{
						author: 'owner',
						text: 'The logo',
					},
				],
			},
			{
				open: true,
			},
		).node.querySelector('textarea'),
	).toBeNull()
})
