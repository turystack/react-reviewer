// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

import {
	caseKeyOf,
	isCaseKey,
	NEW_MEMORY,
	readCaseMemory,
	writeCaseMemory,
} from './case-memory.js'

const KEY = 'react-reviewer:cases'

afterEach(() => {
	vi.restoreAllMocks()
	sessionStorage.clear()
})

it('tells the key of a case from the one of a mark', () => {
	expect(caseKeyOf('order.json', 'paid')).toBe('case:order.json/paid')
	expect(isCaseKey(caseKeyOf('order.json', 'paid'))).toBe(true)
	expect(isCaseKey('2026-12-22-round-1/007')).toBe(false)
})

it('keeps the open panel, and forgets it once closed', () => {
	expect(readCaseMemory()).toBeNull()
	const open = {
		...NEW_MEMORY,
		scope: 'project' as const,
		writing: {
			key: 'case:order.json/paid',
			text: 'Only for',
		},
	}
	writeCaseMemory(open)
	expect(readCaseMemory()).toEqual(open)

	writeCaseMemory(null)
	expect(readCaseMemory()).toBeNull()
})

it('fills in what an earlier version did not keep', () => {
	sessionStorage.setItem(KEY, '{"focused":"case:order.json/paid"}')

	expect(readCaseMemory()).toEqual({
		...NEW_MEMORY,
		focused: 'case:order.json/paid',
	})
})

it('has no memory of what it cannot read or keep', () => {
	sessionStorage.setItem(KEY, '{')
	expect(readCaseMemory()).toBeNull()

	sessionStorage.clear()
	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
		throw new DOMException('Full', 'QuotaExceededError')
	})
	expect(() => writeCaseMemory(NEW_MEMORY)).not.toThrow()
	expect(readCaseMemory()).toBeNull()
})
