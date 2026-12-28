// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { locate } from './anchor.js'
import { framedIn } from './design.js'
import { arriveAt, forgetJump, goTo, pendingJump } from './jump.js'

import type { Mark } from '../schema.js'

vi.mock('./anchor.js', () => ({
	locate: vi.fn(),
}))
vi.mock('./design.js', () => ({
	framedIn: vi.fn(),
}))

const KEY = 'react-reviewer:jump'
const MARK_KEY = '2026-12-22-round-1/007'

let assign: ReturnType<typeof vi.fn>
let reload: ReturnType<typeof vi.fn>

function openAt(address: string) {
	const { hash, href, origin, pathname, search } = new URL(address)
	vi.stubGlobal('location', {
		assign,
		hash,
		href,
		origin,
		pathname,
		reload,
		search,
	})
}

beforeEach(() => {
	assign = vi.fn()
	reload = vi.fn()
	vi.mocked(framedIn).mockReturnValue(null)
	vi.mocked(locate).mockReturnValue(null)
	openAt('http://shop.localhost/orders?page=2')
})

afterEach(() => {
	document.body.innerHTML = ''
	sessionStorage.clear()
	vi.useRealTimers()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

describe('going to an address', () => {
	it('stays when the page is there, whatever turned the bar on', () => {
		openAt('http://shop.localhost/orders?page=2&reviewer=on')

		expect(goTo('/orders?page=2', MARK_KEY)).toBe(true)
		expect(assign).not.toHaveBeenCalled()
		expect(sessionStorage.getItem(KEY)).toBeNull()
	})

	it('in the same app, keeps the request in the tab', () => {
		expect(goTo('/customers', MARK_KEY)).toBe(false)
		expect(String(assign.mock.calls[0]?.[0])).toBe(
			'http://shop.localhost/customers',
		)
		expect(sessionStorage.getItem(KEY)).toBe(MARK_KEY)
		expect(reload).not.toHaveBeenCalled()
	})

	it('loads the page again when only the hash changes, which alone would not', () => {
		expect(goTo('/orders?page=2#total', MARK_KEY)).toBe(false)
		expect(assign).toHaveBeenCalledOnce()
		expect(reload).toHaveBeenCalledOnce()
	})

	it('in another app, sends the request in the address', () => {
		expect(goTo('http://admin.localhost/users', MARK_KEY)).toBe(false)
		expect(String(assign.mock.calls[0]?.[0])).toBe(
			'http://admin.localhost/users#react-reviewer=2026-12-22-round-1%2F007',
		)
		expect(sessionStorage.getItem(KEY)).toBeNull()
	})

	it('in another app from the Design, opens in the place of the Design', () => {
		vi.mocked(framedIn).mockReturnValue({
			design: {
				scenarios: {},
				url: '',
			},
			shown: true,
		})
		const open = vi.spyOn(window, 'open').mockReturnValue(null)

		expect(goTo('http://admin.localhost/users', MARK_KEY)).toBe(false)
		expect(open).toHaveBeenCalledWith(expect.any(URL), '_top')
		expect(assign).not.toHaveBeenCalled()
	})
})

describe('the request that brought the page', () => {
	it('leaves the address and stays in the tab until arrival', () => {
		const replaceState = vi
			.spyOn(window.history, 'replaceState')
			.mockImplementation(() => {})
		openAt(
			'http://admin.localhost/users?page=2#react-reviewer=2026-12-22-round-1%2F007',
		)

		expect(pendingJump()).toBe(MARK_KEY)
		expect(replaceState).toHaveBeenCalledWith(null, '', '/users?page=2')
		openAt('http://admin.localhost/users?page=2')
		expect(pendingJump()).toBe(MARK_KEY)

		forgetJump()
		expect(pendingJump()).toBeNull()
	})

	it('is none in an address written wrong, or without storage', () => {
		vi.spyOn(window.history, 'replaceState').mockImplementation(() => {})
		openAt('http://admin.localhost/users#react-reviewer=%E0%A4%A')
		expect(pendingJump()).toBeNull()

		const refuse = () => {
			throw new DOMException('Denied', 'SecurityError')
		}
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse)
		vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(refuse)
		openAt('http://admin.localhost/users')
		expect(pendingJump()).toBeNull()
		expect(forgetJump).not.toThrow()
	})
})

describe('arriving', () => {
	const markAt = (
		containers: Mark['scroll']['containers'] = [],
		element: object | null = {},
	) =>
		({
			element,
			scroll: {
				containers,
				window: {
					x: 0,
					y: 480,
				},
			},
		}) as Mark
	const never = () => false

	beforeEach(() => {
		vi.useFakeTimers()
		vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
	})

	function found(visible: boolean) {
		document.body.innerHTML = '<button>Save</button>'
		const button = document.querySelector('button') as HTMLButtonElement
		button.getBoundingClientRect = () =>
			new DOMRect(0, visible ? 0 : 5000, 100, 20)
		button.scrollIntoView = vi.fn()
		vi.mocked(locate).mockReturnValue({
			by: 'name',
			element: button,
		})

		return button
	}

	it('scrolls back, and to the element when it is still out of sight', async () => {
		const button = found(false)

		await expect(arriveAt(markAt(), never)).resolves.toEqual({
			element: button,
			type: 'found',
		})
		expect(window.scrollTo).toHaveBeenCalledWith(0, 480)
		expect(button.scrollIntoView).toHaveBeenCalledWith({
			block: 'center',
		})
	})

	it('leaves the scroll alone when the element is in sight', async () => {
		const button = found(true)
		await arriveAt(markAt(), never)

		expect(button.scrollIntoView).not.toHaveBeenCalled()
	})

	it('scrolls each panel once it has the content to reach the point', async () => {
		document.body.innerHTML = '<div id="panel"></div>'
		const panel = document.querySelector('div') as HTMLElement
		let height = 100
		vi.spyOn(panel, 'scrollHeight', 'get').mockImplementation(() => height)
		vi.spyOn(panel, 'clientHeight', 'get').mockReturnValue(100)
		const arrival = arriveAt(
			markAt(
				[
					{
						left: 12,
						selector: '#panel',
						top: 300,
					},
				],
				null,
			),
			never,
		)
		await vi.advanceTimersByTimeAsync(400)
		expect(panel.scrollTop).toBe(0)

		height = 400
		await vi.advanceTimersByTimeAsync(200)
		await expect(arrival).resolves.toEqual({
			type: 'scrolled',
		})
		expect(panel.scrollTop).toBe(300)
		expect(panel.scrollLeft).toBe(12)
	})

	it('gives up after ten seconds, and says what it could not find', async () => {
		const missing = arriveAt(markAt(), never)
		const scrolled = arriveAt(
			markAt(
				[
					{
						left: 0,
						selector: '[broken',
						top: 300,
					},
				],
				null,
			),
			never,
		)
		await vi.advanceTimersByTimeAsync(10_400)

		await expect(missing).resolves.toEqual({
			type: 'missing',
		})
		await expect(scrolled).resolves.toEqual({
			type: 'scrolled',
		})
	})

	it('stops when someone goes elsewhere meanwhile', async () => {
		let cancelled = false
		const arrival = arriveAt(markAt(), () => cancelled)
		await vi.advanceTimersByTimeAsync(400)
		cancelled = true
		await vi.advanceTimersByTimeAsync(200)

		await expect(arrival).resolves.toEqual({
			type: 'cancelled',
		})
	})
})
