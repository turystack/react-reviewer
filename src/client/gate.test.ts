// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { decide } from './start.js'

vi.mock('./start.js', () => ({
	decide: vi.fn(),
}))

const loaded = vi.fn()
const joinDesign = vi.fn()

vi.mock('./design.js', () => ({
	joinDesign: (hooks: unknown) => joinDesign(hooks),
}))

beforeEach(() => {
	vi.useFakeTimers()
	vi.resetModules()
	vi.doMock('./client.js', () => {
		loaded()

		return {}
	})
	loaded.mockClear()
	joinDesign.mockClear()
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

it('loads the bar only when the browser is idle', async () => {
	vi.mocked(decide).mockReturnValue('start')
	const idle = vi.fn<typeof requestIdleCallback>()
	vi.stubGlobal('requestIdleCallback', idle)
	await import('./gate.js')
	expect(loaded).not.toHaveBeenCalled()
	expect(idle).toHaveBeenCalledWith(expect.any(Function), {
		timeout: 500,
	})

	idle.mock.calls[0]?.[0]({} as IdleDeadline)
	await vi.waitFor(() => expect(loaded).toHaveBeenCalledOnce())
})

it('waits for the body, in a browser that does not say when it is idle', async () => {
	vi.mocked(decide).mockReturnValue('start')
	const body = vi.spyOn(document, 'body', 'get')
	body.mockReturnValue(null as unknown as HTMLElement)
	await import('./gate.js')
	await vi.advanceTimersByTimeAsync(300)
	expect(loaded).not.toHaveBeenCalled()

	body.mockRestore()
	await vi.advanceTimersByTimeAsync(100)
	await vi.waitFor(() => expect(loaded).toHaveBeenCalledOnce())
})

it('in a frame, loads once the page around allows it', async () => {
	vi.mocked(decide).mockReturnValue('ask')
	await import('./gate.js')
	await vi.advanceTimersByTimeAsync(1000)
	expect(loaded).not.toHaveBeenCalled()

	joinDesign.mock.calls[0]?.[0].onState()
	await vi.advanceTimersByTimeAsync(100)
	await vi.waitFor(() => expect(loaded).toHaveBeenCalledOnce())
})

it('stays away when it was turned off', async () => {
	vi.mocked(decide).mockReturnValue('stay')
	await import('./gate.js')
	await vi.advanceTimersByTimeAsync(1000)

	expect(loaded).not.toHaveBeenCalled()
	expect(joinDesign).not.toHaveBeenCalled()
})
