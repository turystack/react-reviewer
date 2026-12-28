// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

import { readListMemory, writeListMemory } from './list-memory.js'

const KEY = 'react-reviewer:list'
const fresh = {
	current: null,
	filter: null,
	open: false,
	query: '',
	scroll: 0,
	texts: {},
	toggled: [],
}

afterEach(() => {
	vi.restoreAllMocks()
	sessionStorage.clear()
})

it('starts closed, and comes back as it was left', () => {
	expect(readListMemory()).toEqual(fresh)
	const left = {
		...fresh,
		filter: 'check' as const,
		open: true,
		scroll: 240,
	}
	writeListMemory(left)

	expect(readListMemory()).toEqual(left)
})

it('fills in what an earlier version did not keep', () => {
	sessionStorage.setItem(KEY, '{"query":"total"}')

	expect(readListMemory()).toEqual({
		...fresh,
		query: 'total',
	})
})

it('starts over from what it cannot read', () => {
	sessionStorage.setItem(KEY, '{')

	expect(readListMemory()).toEqual(fresh)
})

it('works without storage, only not across a reload', () => {
	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
		throw new DOMException('Full', 'QuotaExceededError')
	})

	expect(() =>
		writeListMemory({
			...fresh,
			open: true,
		}),
	).not.toThrow()
	expect(readListMemory().open).toBe(false)
})
