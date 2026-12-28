const KEY = 'react-reviewer:cases'

/**
 * The open panel of cases, kept in the tab: going to a case and a change in the
 * code both reload the page, and neither may lose the place or the text.
 */
export type CaseMemory = {
	/** The missing case being written, and the file it goes to. */
	adding: {
		file: string
		text: string
	} | null
	/** Files whose cases covered by default are showing. */
	expanded: string[]
	/** The case someone went to. */
	focused: string | null
	scope: 'project' | 'screen'
	/** How far the list was when it closed. */
	scroll?: number
	/** What is wrong with a case, being written. */
	writing: {
		key: string
		text: string
	} | null
}

export const NEW_MEMORY: CaseMemory = {
	adding: null,
	expanded: [],
	focused: null,
	scope: 'screen',
	writing: null,
}

export const caseKeyOf = (file: string, id: string) => `case:${file}/${id}`

export const isCaseKey = (key: string) => key.startsWith('case:')

export function readCaseMemory(): CaseMemory | null {
	try {
		const text = sessionStorage.getItem(KEY)

		return text
			? {
					...NEW_MEMORY,
					...JSON.parse(text),
				}
			: null
	} catch {
		return null
	}
}

/** Null forgets it: the panel was closed. */
export function writeCaseMemory(memory: CaseMemory | null): void {
	try {
		if (memory) {
			sessionStorage.setItem(KEY, JSON.stringify(memory))
		} else {
			sessionStorage.removeItem(KEY)
		}
	} catch {
		// Without storage, it does not survive a reload.
	}
}
