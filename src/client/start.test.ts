import { afterEach, describe, expect, it, vi } from 'vitest'

import { decide } from './start.js'

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

function storage(): Storage {
	const values = new Map<string, string>()

	return {
		getItem: (key: string) => values.get(key) ?? null,
		removeItem: (key: string) => values.delete(key),
		setItem: (key: string, value: string) => values.set(key, value),
	} as unknown as Storage
}

function browser(change: { automated?: boolean; embedded?: boolean } = {}) {
	const environment = {
		automated: false,
		embedded: false,
		preference: storage(),
		tab: storage(),
		...change,
	}

	return (query = '') =>
		decide({
			...environment,
			openedUrl: `http://shop.localhost/${query}`,
		})
}

it('shows for whoever opens the page normally', () => {
	expect(browser()()).toBe('start')
})

it.each([
	[
		'a frame',
		{
			embedded: true,
		},
		'ask',
	],
	[
		'an automated browser',
		{
			automated: true,
		},
		'stay',
	],
])('stays out of %s, unless ?reviewer=on', (_, change, before) => {
	const open = browser(change)

	expect(open()).toBe(before)
	expect(open('?reviewer=on')).toBe('start')
	expect(open()).toBe('start')
})

it('?reviewer=off holds until someone turns it on again', () => {
	const open = browser()

	expect(open('?reviewer=off')).toBe('stay')
	expect(open()).toBe('stay')
	expect(open('?reviewer=on')).toBe('start')
	expect(open()).toBe('start')
})

it('?reviewer=off holds in a frame too, whatever the page around says', () => {
	const open = browser({
		embedded: true,
	})

	expect(open('?reviewer=off')).toBe('stay')
	expect(open()).toBe('stay')
})

describe('in the browser itself', () => {
	function openPage({
		embedded = false,
		href = 'http://shop.localhost/orders',
		openedUrl,
		webdriver = false,
	}: {
		embedded?: boolean
		href?: string
		openedUrl?: string
		webdriver?: boolean
	} = {}) {
		const self = {}
		const page = {
			localStorage: storage(),
			location: {
				href,
			},
			self,
			sessionStorage: storage(),
			top: embedded ? {} : self,
		}
		vi.stubGlobal('window', page)
		vi.stubGlobal('navigator', {
			webdriver,
		})
		vi.spyOn(performance, 'getEntriesByType').mockReturnValue(
			openedUrl
				? [
						{
							name: openedUrl,
						} as PerformanceEntry,
					]
				: [],
		)

		return page
	}

	it('knows a frame and an automated browser', () => {
		openPage()
		expect(decide()).toBe('start')
		openPage({
			embedded: true,
		})
		expect(decide()).toBe('ask')
		openPage({
			webdriver: true,
		})
		expect(decide()).toBe('stay')
	})

	it('goes by the address the page opened with, which the router may have changed', () => {
		const page = openPage({
			openedUrl: 'http://shop.localhost/?reviewer=off',
		})

		expect(decide()).toBe('stay')
		expect(page.localStorage.getItem('react-reviewer:enabled')).toBe('off')
	})

	it('goes by the current address when the browser does not say the first one', () => {
		const page = openPage({
			href: 'http://shop.localhost/?reviewer=on',
			webdriver: true,
		})

		expect(decide()).toBe('start')
		expect(page.sessionStorage.getItem('react-reviewer:enabled')).toBe('on')
	})

	it('stays out of a page that is not allowed to keep anything', () => {
		const page = openPage()
		Object.defineProperty(page, 'localStorage', {
			get: () => {
				throw new Error('SecurityError')
			},
		})

		expect(decide()).toBe('stay')
	})
})
