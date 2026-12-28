// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { NEW_MEMORY } from './case-memory.js'
import { type CasesView, createCases } from './cases.js'
import { handlersOf } from './dom.js'

import { CaseSchema } from '../case-schema.js'

const FILE = 'order.json'

const caseOf = (id: string, change: object = {}) => ({
	...CaseSchema.parse({
		given: `Given ${id}`,
		group: 'Refund',
		id,
		kind: 'decision',
		path: '/orders',
		then: 'It works',
		...change,
	}),
	on_screen: true,
})

afterEach(() => {
	document.body.innerHTML = ''
})

function open(
	cases: ReturnType<typeof caseOf>[],
	change: Partial<CasesView> = {},
	owner: string | null = 'shop',
) {
	const hooks = {
		onAdd: vi.fn(),
		onAnswer: vi.fn(),
		onChange: vi.fn(),
		onClose: vi.fn(),
		onDelete: vi.fn(),
		onOpen: vi.fn(),
		onType: vi.fn(),
	}
	const node = createCases(
		{
			...NEW_MEMORY,
			app: 'shop',
			confirming: null,
			state: {
				files: [
					{
						app: owner,
						cases,
						conflict: false,
						feature: 'Orders',
						file: FILE,
						problems: [],
					},
				],
			},
			...change,
		},
		hooks,
	)
	document.body.append(node)

	return {
		hooks,
		node,
		press: (key: string) =>
			handlersOf(node.querySelector(`[data-key="${key}"]`) as Element)?.click?.(
				new MouseEvent('click'),
			),
	}
}

it('asks each decision on its own, and only shows the rules', () => {
	const cases = [
		caseOf('paid'),
		caseOf('loading', {
			kind: 'default',
		}),
	]
	const { hooks, node, press } = open(cases)

	expect(node.querySelector('header')?.textContent).toContain('1 waiting')
	expect(node.querySelector('.given')?.textContent).toBe('Given paid')
	expect(node.querySelector('.then')?.textContent).toBe('It works')
	expect(node.textContent).not.toContain('Given loading')
	press('right:case:order.json/paid')
	expect(hooks.onAnswer).toHaveBeenCalledWith(FILE, 'paid', {
		answer: 'right',
		given: 'Given paid',
		then: 'It works',
	})

	press(`rules:${FILE}`)
	expect(hooks.onChange).toHaveBeenCalledWith({
		expanded: [
			FILE,
		],
	})
	const { node: expanded } = open(cases, {
		expanded: [
			FILE,
		],
	})
	expect(expanded.textContent).toContain('Given loading')
	expect(
		expanded.querySelector('[data-key="right:case:order.json/loading"]'),
	).toBeNull()
})

it('Wrong asks what is wrong before it saves', () => {
	const key = 'case:order.json/paid'
	const { hooks, press } = open([
		caseOf('paid'),
	])
	press(`wrong:${key}`)
	expect(hooks.onAnswer).not.toHaveBeenCalled()
	expect(hooks.onChange).toHaveBeenCalledWith(
		{
			writing: {
				key,
				text: '',
			},
		},
		`text:${key}`,
	)

	const { hooks: writing, node } = open(
		[
			caseOf('paid'),
		],
		{
			writing: {
				key,
				text: '',
			},
		},
	)
	const field = node.querySelector('textarea') as HTMLTextAreaElement
	const enter = () =>
		handlersOf(field)?.keydown?.(
			new KeyboardEvent('keydown', {
				key: 'Enter',
			}),
		)
	enter()
	expect(writing.onAnswer).not.toHaveBeenCalled()
	expect(node.querySelector('[role="alert"]')?.textContent).not.toBe('')
	field.value = ' Only for 90 days '
	enter()
	expect(writing.onAnswer).toHaveBeenCalledWith(
		FILE,
		'paid',
		expect.objectContaining({
			answer: 'wrong',
			comment: 'Only for 90 days',
		}),
	)
})

it('says what was answered before the text changed', () => {
	const { node } = open([
		caseOf('paid', {
			last_answer: {
				answered_at: '2026-12-22T10:00:00.000Z',
				given: 'Given paid',
				status: 'right',
				then: 'Another thing',
			},
			status: 'right',
		}),
	])

	expect(node.textContent).toContain(
		'Changed since you answered Right to “Given paid → Another thing”',
	)
})

it('opens an address, unless it is a path of another app', () => {
	const cases = [
		caseOf('paid', {
			open: '/orders?order=8',
		}),
		caseOf('unpaid'),
	]
	const { hooks, node, press } = open(cases)
	press('open:case:order.json/paid')
	expect(hooks.onOpen).toHaveBeenCalledWith(
		'/orders?order=8',
		'case:order.json/paid',
	)
	expect(node.querySelectorAll('[data-key^="open:"]')).toHaveLength(1)

	expect(
		open(cases, {}, 'admin').node.querySelector('[data-key^="open:"]'),
	).toBeNull()
})

it('goes from this screen to the whole project, each with what still waits', () => {
	const cases = [
		caseOf('paid', {
			status: 'right',
		}),
		{
			...caseOf('list'),
			on_screen: false,
		},
	]
	const { node } = open(cases)
	expect(node.querySelector('header')?.textContent).toContain('All answered')
	expect(node.textContent).not.toContain('Given list')

	const { node: project } = open(cases, {
		scope: 'project',
	})
	expect(project.querySelector('.feature')?.textContent).toBe(
		'Ordersshop1 waiting',
	)
	expect(project.textContent).toContain('Given list')

	// With every case on this screen, there is nothing to choose.
	expect(
		open([
			caseOf('paid'),
		]).node.querySelector('.tabs'),
	).toBeNull()
})

describe('writing', () => {
	const key = 'case:order.json/paid'
	const writing = {
		key,
		text: 'Only for',
	}
	const adding = {
		file: FILE,
		text: 'Empty list',
	}
	const fieldOf = (node: Element) =>
		node.querySelector('textarea') as HTMLTextAreaElement
	const type = (
		field: Element,
		name: string,
		options: KeyboardEventInit = {},
	) =>
		handlersOf(field)?.keydown?.(
			new KeyboardEvent('keydown', {
				key: name,
				...options,
			}),
		)

	it('keeps the text while it is typed, and gives it back on cancel', () => {
		const { hooks, node, press } = open(
			[
				caseOf('paid'),
			],
			{
				writing,
			},
		)
		const field = fieldOf(node)
		expect(field.value).toBe('Only for')
		// The answers wait while someone writes.
		expect(node.querySelector('.answers')).toBeNull()

		field.value = 'Only for 90 days'
		handlersOf(field)?.input?.(new InputEvent('input'))
		expect(hooks.onType).toHaveBeenCalledExactlyOnceWith({
			writing: {
				key,
				text: 'Only for 90 days',
			},
		})

		press(`cancel:text:${key}`)
		type(field, 'Escape')
		expect(hooks.onChange.mock.calls).toEqual([
			[
				{
					writing: null,
				},
				`wrong:${key}`,
			],
			[
				{
					writing: null,
				},
				`wrong:${key}`,
			],
		])
	})

	it('Enter saves once, and not while it breaks the line or ends a word', () => {
		const { hooks, node } = open(
			[
				caseOf('paid'),
			],
			{
				writing,
			},
		)
		const field = fieldOf(node)

		for (const options of [
			{
				shiftKey: true,
			},
			{
				isComposing: true,
			},
			{
				repeat: true,
			},
		]) {
			type(field, 'Enter', options)
		}

		expect(hooks.onAnswer).not.toHaveBeenCalled()
		type(field, 'Enter')
		expect(hooks.onAnswer).toHaveBeenCalledOnce()
	})

	it('a missing case starts in the first feature on view', () => {
		const { hooks, press } = open([
			caseOf('paid'),
		])
		press('add')

		expect(hooks.onChange).toHaveBeenCalledExactlyOnceWith(
			{
				adding: {
					file: FILE,
					text: '',
				},
			},
			'text:add',
		)
	})

	it('a missing case goes to the feature chosen, with what was typed', () => {
		const files = [
			FILE,
			'customer.json',
		].map((file) => ({
			app: 'shop',
			cases: [
				caseOf('paid'),
			],
			conflict: false,
			feature: file.replace('.json', ''),
			file,
			problems: [],
		}))
		const { hooks, node, press } = open([], {
			adding,
			state: {
				files,
			},
		})
		const choice = node.querySelector('select') as HTMLSelectElement
		expect(choice.value).toBe(FILE)
		choice.value = 'customer.json'
		choice.dispatchEvent(new Event('change'))
		expect(hooks.onType).toHaveBeenLastCalledWith({
			adding: {
				file: 'customer.json',
				text: 'Empty list',
			},
		})

		const field = fieldOf(node)
		field.value = 'The list is empty'
		handlersOf(field)?.input?.(new InputEvent('input'))
		expect(hooks.onType).toHaveBeenLastCalledWith({
			adding: {
				file: 'customer.json',
				text: 'The list is empty',
			},
		})
		press('save:text:add')
		expect(hooks.onAdd).toHaveBeenCalledExactlyOnceWith(
			'customer.json',
			'The list is empty',
		)
		press('cancel:text:add')
		expect(hooks.onChange).toHaveBeenLastCalledWith(
			{
				adding: null,
			},
			'add',
		)
	})

	it('a missing case has no feature to choose when there is only one', () => {
		const { hooks, node, press } = open(
			[
				caseOf('paid'),
			],
			{
				adding: {
					...adding,
					file: 'gone.json',
				},
			},
		)
		expect(node.querySelector('.missing select')).toBeNull()
		press('save:text:add')

		expect(hooks.onAdd).toHaveBeenCalledExactlyOnceWith(FILE, 'Empty list')
	})
})

describe('a case someone added', () => {
	const added = caseOf('empty', {
		author: 'person',
		last_answer: {
			answered_at: '2026-12-22T10:00:00.000Z',
			answered_by: 'Ana Lopes',
			given: 'The list is empty',
			status: 'wrong',
			then: '',
		},
		then: '',
	})
	const key = 'case:order.json/empty'

	it('waits for the agent to write it, and is not answered', () => {
		const { hooks, node, press } = open([
			added,
		])

		expect(node.textContent).toContain(
			'Added by Ana Lopes. Your agent still has to write it.',
		)
		expect(node.textContent).toContain(
			'Ana Lopes asked for “The list is empty”',
		)
		expect(node.querySelector('[data-key^="right:"]')).toBeNull()
		press(`delete:${key}`)
		expect(hooks.onDelete).not.toHaveBeenCalled()
		expect(hooks.onChange).toHaveBeenCalledExactlyOnceWith({
			confirming: key,
		})
	})

	it('is deleted only when asked twice', () => {
		const { hooks, node, press } = open(
			[
				added,
			],
			{
				confirming: key,
			},
		)
		expect(node.querySelector('.danger')?.textContent).toBe('Really delete')
		press(`delete:${key}`)

		expect(hooks.onDelete).toHaveBeenCalledExactlyOnceWith(FILE, 'empty')
	})

	it('says it was you when no name was written down', () => {
		const { node } = open([
			caseOf('empty', {
				author: 'person',
				then: '',
			}),
		])

		expect(node.textContent).toContain('Added by you.')
	})
})

it('says who answered Right, and what was said about Wrong', () => {
	const { node } = open(
		[
			caseOf('paid', {
				last_answer: {
					answered_at: '2020-05-04T10:00:00.000Z',
					answered_by: 'Ana Lopes',
					given: 'Given paid',
					status: 'right',
					then: 'It works',
				},
				status: 'right',
			}),
			caseOf('late', {
				messages: [
					{
						author: 'person',
						created_by: 'Rui Costa',
						text: 'Only for 90 days',
					},
					{
						author: 'agent',
						text: 'Changed',
					},
				],
				status: 'wrong',
			}),
		],
		{
			focused: 'case:order.json/late',
		},
	)
	const [right, wrong] = node.querySelectorAll('.case')

	expect(right?.textContent).toContain('Ana Lopes, May 4, 2020')
	expect(
		right?.querySelector('[data-key^="right:"]')?.getAttribute('aria-pressed'),
	).toBe('true')
	expect(
		[
			...(wrong?.querySelectorAll('.say b') ?? []),
		].map(({ textContent }) => textContent),
	).toEqual([
		'Rui Costa',
		'Agent',
	])
	expect(wrong?.getAttribute('aria-current')).toBe('true')
	expect(right?.getAttribute('aria-current')).toBeNull()
})

it('folds the rules back', () => {
	const { hooks, press } = open(
		[
			caseOf('loading', {
				kind: 'default',
			}),
		],
		{
			expanded: [
				'customer.json',
				FILE,
			],
		},
	)
	press(`rules:${FILE}`)

	expect(hooks.onChange).toHaveBeenCalledExactlyOnceWith({
		expanded: [
			'customer.json',
		],
	})
})

it('goes to the whole project, and closes by the button or by Escape', () => {
	const { hooks, node, press } = open([
		caseOf('paid'),
		{
			...caseOf('list'),
			on_screen: false,
		},
	])
	press('scope:project')
	expect(hooks.onChange).toHaveBeenCalledExactlyOnceWith({
		scope: 'project',
	})

	press('close')
	const type = (key: string) =>
		handlersOf(node)?.keydown?.(
			new KeyboardEvent('keydown', {
				key,
			}),
		)
	type('a')
	expect(hooks.onClose).toHaveBeenCalledOnce()
	type('Escape')
	expect(hooks.onClose).toHaveBeenCalledTimes(2)
})

it('without cases to show, says where they are, and what could not be read', () => {
	const { node } = open([
		{
			...caseOf('list'),
			on_screen: false,
		},
	])
	expect(node.querySelector('.empty')?.textContent).toBe(
		'No cases for this screen yet. The other screens are in Whole project.',
	)
	expect(node.querySelector('.missing')).toBeNull()

	const { node: broken } = open([], {
		state: {
			files: [
				{
					app: null,
					cases: [],
					conflict: false,
					feature: 'Orders',
					file: FILE,
					problems: [
						'order.json: not valid JSON',
					],
				},
			],
		},
	})
	expect(broken.querySelector('.error')?.textContent).toBe(
		'order.json: not valid JSON',
	)
	expect(broken.querySelector('.empty')?.textContent).toBe(
		'No cases yet. Your agent writes them, and you answer here.',
	)
})
