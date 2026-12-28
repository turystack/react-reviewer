// @vitest-environment jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	type MockInstance,
	vi,
} from 'vitest'

import { createFrames, FRAME } from './design.js'

const APP = 'http://shop.localhost:5173'
const TYPE = 'react-reviewer:design'

const hooks = {
	onArm: vi.fn(),
	onChange: vi.fn(),
}
// One for the page, as in the bar: it listens for as long as the page is open.
const frames = createFrames(hooks)

beforeEach(() => {
	vi.useFakeTimers()
	vi.spyOn(window, 'focus').mockImplementation(() => {})
})

afterEach(() => {
	document.body.innerHTML = ''
	frames.update()
	frames.show('app')
	vi.useRealTimers()
	vi.restoreAllMocks()
	vi.clearAllMocks()
})

function open(context: string | null = '{}') {
	const frame = document.createElement('iframe')

	if (context !== null) {
		frame.setAttribute(FRAME, context)
	}

	document.body.append(frame)
	const heard = vi
		.spyOn(frame.contentWindow as Window, 'postMessage')
		.mockImplementation(() => {})
	const say = (word: string, origin = APP) =>
		window.dispatchEvent(
			new MessageEvent('message', {
				data: {
					say: word,
					type: TYPE,
				},
				origin,
				source: frame.contentWindow,
			}),
		)
	frames.update()

	return {
		frame,
		heard,
		last: () => heard.mock.calls.at(-1),
		say,
	}
}

it('allows the frame that asks, and tells it how the app is set', () => {
	const { last, say } = open(
		'{"scenarios":{"listOrders":"empty"},"session":"mocked"}',
	)
	say('ask')

	expect(last()).toEqual([
		{
			design: {
				scenarios: {
					listOrders: 'empty',
				},
				session: 'mocked',
				url: window.location.href,
			},
			say: 'state',
			shown: true,
			type: TYPE,
		},
		APP,
	])
})

it.each([
	[
		'a frame the page did not allow',
		null,
		APP,
	],
	[
		'a site that is not on this computer',
		'{}',
		'https://evil.example',
	],
])('says nothing to %s', (_, context, origin) => {
	const { heard, say } = open(context)
	heard.mockClear()
	say('ask', origin)

	expect(heard).not.toHaveBeenCalled()
})

it('shows one bar at a time, the app first', () => {
	const { last, say } = open()

	// While the frame loads, neither is there yet.
	expect(frames.yields()).toBe(true)
	expect(frames.side()).toBeNull()

	say('ask')
	say('ready')
	expect(frames.side()).toBe('app')
	expect(frames.yields()).toBe(true)

	say('page')
	expect(frames.side()).toBe('page')
	expect(frames.yields()).toBe(false)
	expect(last()?.[0]).toMatchObject({
		say: 'state',
		shown: false,
	})

	frames.show('app')
	expect(frames.yields()).toBe(true)
	expect(last()?.[0]).toMatchObject({
		shown: true,
	})
})

it('keeps the bar of the page when the app has none', () => {
	open()
	vi.advanceTimersByTime(3000)

	expect(frames.yields()).toBe(false)
	expect(frames.side()).toBeNull()
})

it('asks again on each page the frame opens', () => {
	const { say } = open()
	say('ask')
	say('ready')
	say('bye')
	expect(frames.yields()).toBe(true)
	vi.advanceTimersByTime(1000)
	say('ask')
	say('ready')
	vi.advanceTimersByTime(5000)
	expect(frames.side()).toBe('app')

	say('bye')
	vi.advanceTimersByTime(3000)
	expect(frames.yields()).toBe(false)
})

it('tells a change of scenario once', () => {
	const { frame, heard, say } = open()
	say('ask')
	heard.mockClear()
	frame.setAttribute(FRAME, '{"scenarios":{"listOrders":"error"}}')
	frames.update()
	frames.update()

	expect(heard).toHaveBeenCalledOnce()
})

it('takes the shortcut to the bar on view', () => {
	const { last, say } = open()
	say('ask')
	frames.arm()
	expect(last()?.[0]).toMatchObject({
		say: 'arm',
	})

	say('arm')
	expect(hooks.onArm).toHaveBeenCalledOnce()
})

it('leaves the shortcut alone when the frame has not asked yet', () => {
	const { heard } = open()
	heard.mockClear()
	frames.arm()

	expect(heard).not.toHaveBeenCalled()
})

it('answers the frame even when what the page says of it cannot be read', () => {
	const { last, say } = open('{')
	say('ask')

	expect(last()?.[0]).toMatchObject({
		design: {
			url: window.location.href,
		},
		say: 'state',
	})
})

describe('in the frame', () => {
	/** The page around, a window of its own. */
	let around: Window
	let asked: MockInstance<Window['postMessage']>
	let listen: MockInstance<typeof window.addEventListener>
	const joined = {
		onArm: vi.fn(),
		onState: vi.fn(),
	}

	beforeEach(() => {
		vi.resetModules()
		listen = vi.spyOn(window, 'addEventListener')
		const frame = document.createElement('iframe')
		document.body.append(frame)
		around = frame.contentWindow as Window
		asked = vi.spyOn(around, 'postMessage').mockImplementation(() => {})
		vi.stubGlobal('parent', around)
	})

	afterEach(() => {
		// It listens for as long as the page is open: here, until the next test.
		for (const [type, listener] of listen.mock.calls) {
			window.removeEventListener(type, listener)
		}

		vi.unstubAllGlobals()
	})

	async function join(hooks: { onArm?: () => void } = joined) {
		const design = await import('./design.js')
		design.joinDesign({
			onState: joined.onState,
			...hooks,
		})

		return design
	}

	const hear = (word: object, origin = APP, source: Window = around) =>
		window.dispatchEvent(
			new MessageEvent('message', {
				data: {
					type: TYPE,
					...word,
				},
				origin,
				source,
			}),
		)

	it('asks the page around, and holds what it allows', async () => {
		const { framedIn, tellDesign } = await join()
		expect(asked).toHaveBeenLastCalledWith(
			{
				say: 'ask',
				type: TYPE,
			},
			'*',
		)
		expect(framedIn()).toBeNull()

		hear({
			design: {
				scenarios: {
					listOrders: 'empty',
				},
				session: 'mocked',
				url: 'http://blueprint.localhost/design',
			},
			say: 'state',
			shown: true,
		})
		expect(framedIn()).toEqual({
			design: {
				scenarios: {
					listOrders: 'empty',
				},
				session: 'mocked',
				url: 'http://blueprint.localhost/design',
			},
			shown: true,
		})
		expect(joined.onState).toHaveBeenCalledOnce()

		// From then on, only the page that allowed it hears.
		tellDesign('ready')
		expect(asked).toHaveBeenLastCalledWith(
			{
				say: 'ready',
				type: TYPE,
			},
			APP,
		)
	})

	it('cuts what it is told to what a record takes', async () => {
		const { framedIn } = await join()
		hear({
			design: {
				scenarios: Object.fromEntries(
					Array.from(
						{
							length: 120,
						},
						(_, index) => [
							`${index}-${'a'.repeat(300)}`,
							1,
						],
					),
				),
				session: 's'.repeat(100),
				url: 'u'.repeat(5000),
			},
			say: 'state',
		})
		const { design, shown } = framedIn() ?? {}
		const scenarios = Object.entries(design?.scenarios ?? {})

		expect(scenarios).toHaveLength(100)
		expect(scenarios[0]?.[0]).toHaveLength(200)
		expect(scenarios[0]?.[1]).toBe('1')
		expect(design?.session).toHaveLength(80)
		expect(design?.url).toHaveLength(4000)
		expect(shown).toBe(false)
	})

	it('hears only the page around, from this computer', async () => {
		const { framedIn } = await join()
		const state = {
			say: 'state',
			shown: true,
		}
		hear(state, 'https://evil.example')
		hear(state, 'null')
		hear(state, APP, window)
		hear({
			...state,
			type: 'another-tool',
		})
		expect(framedIn()).toBeNull()
		expect(joined.onState).not.toHaveBeenCalled()

		hear(state)
		expect(framedIn()?.design.scenarios).toEqual({})
	})

	it('takes the shortcut once it was allowed', async () => {
		await join()
		hear({
			say: 'arm',
		})
		expect(joined.onArm).not.toHaveBeenCalled()
		hear({
			say: 'state',
		})
		hear({
			say: 'arm',
		})

		expect(joined.onArm).toHaveBeenCalledOnce()
	})

	it('asks again when the page says hello, and says goodbye when it leaves', async () => {
		await join()
		asked.mockClear()
		hear({
			say: 'hello',
		})
		window.dispatchEvent(new Event('pagehide'))

		expect(asked.mock.calls.map(([{ say }]) => say)).toEqual([
			'ask',
			'bye',
		])
	})

	it('does nothing outside of a frame', async () => {
		vi.stubGlobal('parent', window)
		const post = vi.spyOn(window, 'postMessage')
		await join()

		expect(post).not.toHaveBeenCalled()
	})
})
