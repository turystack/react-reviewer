// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

import { type BarView, createBar } from './bar.js'
import { handlersOf } from './dom.js'

afterEach(() => {
	vi.restoreAllMocks()
})

function bar(change: Partial<BarView> = {}) {
	const hooks = {
		onArm: vi.fn(),
		onCases: vi.fn(),
		onDisarm: vi.fn(),
		onFinish: vi.fn(),
		onFold: vi.fn(),
		onList: vi.fn(),
		onMenu: vi.fn(),
		onNote: vi.fn(),
		onPage: vi.fn(),
		onSide: vi.fn(),
	}
	const node = createBar(
		{
			armed: false,
			canFinish: true,
			check: 0,
			folded: false,
			menuOpen: false,
			open: 0,
			panel: null,
			position: 'bottom',
			side: null,
			waitingCases: 2,
			...change,
		},
		hooks,
	)
	const find = (name: string) =>
		[
			...node.querySelectorAll('button'),
		].find((button) =>
			(button.getAttribute('aria-label') ?? button.textContent)?.startsWith(
				name,
			),
		) as HTMLButtonElement

	return {
		find,
		hooks,
		node,
		press: (name: string) =>
			handlersOf(find(name))?.click?.(new MouseEvent('click')),
	}
}

it('each button at rest does its own thing', () => {
	const { hooks, press } = bar()
	press('Review')
	press('List')
	press('Test cases')
	press('Note')
	press('Done')
	press('Move the bar')

	for (const hook of [
		hooks.onArm,
		hooks.onList,
		hooks.onCases,
		hooks.onNote,
		hooks.onFinish,
		hooks.onMenu,
	]) {
		expect(hook).toHaveBeenCalledOnce()
	}

	press('Fold the bar')
	expect(hooks.onFold).toHaveBeenCalledExactlyOnceWith(true)
})

it('while marking, offers only the whole page and the way out', () => {
	const { hooks, node, press } = bar({
		armed: true,
		// It opens to mark, whatever it was before.
		folded: true,
	})

	expect(node.textContent).toBe(
		'Click an element or drag an areaWhole pagePExitEsc',
	)
	press('Whole page')
	expect(hooks.onPage).toHaveBeenCalledOnce()
	press('Exit')
	expect(hooks.onDisarm).toHaveBeenCalledOnce()
})

it.each([
	[
		0,
		0,
		null,
		false,
		'Open the review bar, no marks open, 0 to check',
	],
	[
		3,
		0,
		'3',
		false,
		'Open the review bar, 3 marks open, 0 to check',
	],
	[
		3,
		2,
		'2',
		true,
		'Open the review bar, 3 marks open, 2 to check',
	],
])(
	'folded with %i open and %i to check, shows what is next',
	(open, check, count, isCheck, label) => {
		const { hooks, node, press } = bar({
			check,
			folded: true,
			open,
		})
		const badge = node.querySelector('.badge')

		expect(node.classList.contains('folded')).toBe(true)
		expect(badge?.textContent ?? null).toBe(count)
		expect(badge?.classList.contains('check') ?? false).toBe(isCheck)
		expect(node.querySelector('button')?.getAttribute('aria-label')).toBe(label)
		press('Open the review bar')
		expect(hooks.onFold).toHaveBeenCalledExactlyOnceWith(false)
	},
)

it('says which panel is open', () => {
	const expanded = (panel: BarView['panel']) => {
		const { find } = bar({
			panel,
		})

		return [
			'List',
			'Test cases',
		].map((name) => find(name).getAttribute('aria-expanded'))
	}

	expect(expanded(null)).toEqual([
		'false',
		'false',
	])
	expect(expanded('list')).toEqual([
		'true',
		'false',
	])
	expect(expanded('cases')).toEqual([
		'false',
		'true',
	])
})

it('says the shortcut by the name the keyboard has', () => {
	const agent = vi.spyOn(navigator, 'userAgent', 'get')
	const shortcut = () => bar().find('Review').querySelector('kbd')?.textContent
	agent.mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')
	expect(shortcut()).toBe('⌥R')
	agent.mockReturnValue('Mozilla/5.0 (Windows NT 10.0)')
	expect(shortcut()).toBe('Alt+R')
})

it('the arrow that folds points to the edge the bar is on', () => {
	const arrow = (position: BarView['position']) =>
		bar({
			position,
		})
			.find('Fold the bar')
			.querySelector('path')
			?.getAttribute('d')

	expect(arrow('top-left')).toBe('M6 15l6-6 6 6')
	expect(arrow('bottom')).toBe('M6 9l6 6 6-6')
})
