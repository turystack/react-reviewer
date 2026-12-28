// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

import {
	clearDraft,
	type Draft,
	readDraft,
	readPrint,
	saveDraft,
	savePrint,
} from './draft.js'

const draft = {
	comment: 'Half a thought',
	editing: null,
	printRatio: 2,
	scope: {
		type: 'here',
	},
} as Draft

afterEach(() => {
	vi.restoreAllMocks()
	sessionStorage.clear()
})

it('comes back as it was, until it is cleared', () => {
	expect(readDraft()).toBeNull()
	saveDraft(draft)
	savePrint('data:image/png;base64,AA')
	expect(readDraft()).toEqual(draft)
	expect(readPrint()).toBe('data:image/png;base64,AA')

	clearDraft()
	expect(readDraft()).toBeNull()
	expect(readPrint()).toBeNull()
})

it('keeps the text when there is no room for the screenshot', () => {
	saveDraft(draft)
	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
		throw new DOMException('Full', 'QuotaExceededError')
	})
	savePrint('data:image/png;base64,AA')

	expect(readDraft()).toEqual(draft)
	expect(readPrint()).toBeNull()
})

it('has no draft where the browser refuses the storage', () => {
	saveDraft(draft)
	const refuse = () => {
		throw new DOMException('Denied', 'SecurityError')
	}
	vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse)
	vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(refuse)

	expect(readDraft()).toBeNull()
	expect(readPrint()).toBeNull()
	expect(clearDraft).not.toThrow()
})
