import type { ListFilter } from './entries.js'

const KEY = 'react-reviewer:list'

/**
 * The list, kept in the tab: going to a mark may reload the page, and a press
 * outside closes it. Neither may lose the place, or what was being written.
 */
export type ListMemory = {
	/** The mark on view: the last one gone to, checked or edited. */
	current: string | null
	/** Null picks the first one with something in it. */
	filter: ListFilter | null
	open: boolean
	query: string
	scroll: number
	/** What is being written, by the name of its field. */
	texts: Record<string, string>
	/** Cards opened or closed by hand. */
	toggled: string[]
}

const NEW_MEMORY: ListMemory = {
	current: null,
	filter: null,
	open: false,
	query: '',
	scroll: 0,
	texts: {},
	toggled: [],
}

export function readListMemory(): ListMemory {
	try {
		return {
			...NEW_MEMORY,
			...JSON.parse(sessionStorage.getItem(KEY) ?? '{}'),
		}
	} catch {
		return {
			...NEW_MEMORY,
		}
	}
}

export function writeListMemory(memory: ListMemory): void {
	try {
		sessionStorage.setItem(KEY, JSON.stringify(memory))
	} catch {
		// Without storage, it does not survive a reload.
	}
}
