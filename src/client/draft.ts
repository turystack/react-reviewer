import type { NewMark, Scope } from '../schema.js'

const KEY = 'react-reviewer:draft'
const PRINT_KEY = 'react-reviewer:draft-print'

export type Draft = {
	comment: string
	/** Editing a saved mark; null for a new one. */
	editing: {
		id: string
		number: number
		round: string
	} | null
	/** What was marked, still without a comment. */
	mark: Omit<NewMark, 'comment' | 'scope'>
	printRatio: number
	scope: Scope
}

/**
 * The comment being typed, kept in the tab. The page reloads by itself when the
 * code changes, and nothing written may be lost to that.
 */
export function saveDraft(draft: Draft): void {
	write(KEY, JSON.stringify(draft))
}

/** Apart from the text: it is large, and changes only once per mark. */
export function savePrint(print: string): void {
	write(PRINT_KEY, print)
}

function write(key: string, value: string) {
	try {
		sessionStorage.setItem(key, value)
	} catch {
		// With no room for the screenshot, the text is still kept and the mark is saved without it.
	}
}

export function readPrint(): string | null {
	try {
		return sessionStorage.getItem(PRINT_KEY)
	} catch {
		return null
	}
}

export function readDraft(): Draft | null {
	try {
		const text = sessionStorage.getItem(KEY)

		return text ? (JSON.parse(text) as Draft) : null
	} catch {
		return null
	}
}

export function clearDraft(): void {
	try {
		sessionStorage.removeItem(KEY)
		sessionStorage.removeItem(PRINT_KEY)
	} catch {
		// Without storage, there was no draft.
	}
}
