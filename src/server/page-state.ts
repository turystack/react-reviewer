import { waitingOn } from './case-store.js'

import type { CaseFileState } from '../case-schema.js'
import type { Mark, PageState, ReviewState } from '../schema.js'

/** Marks drawn over a page: still in play, and tied to a place on it. */
function isOnPage(mark: Mark, app: string, path: string): boolean {
	return (
		mark.app === app &&
		mark.mark !== null &&
		mark.mark.mode !== 'page' &&
		mark.status !== 'approved' &&
		URL.canParse(mark.url) &&
		new URL(mark.url).pathname === path
	)
}

export function pageStateOf(
	{ rounds }: ReviewState,
	cases: CaseFileState[],
	app: string,
	path: string,
): PageState {
	const state: PageState = {
		can_finish: rounds.some(({ marks, mine }) => mine && marks.length > 0),
		check: 0,
		conflicts: [
			...rounds.flatMap(({ conflicts }) => conflicts),
			...cases.filter(({ conflict }) => conflict).map(({ file }) => file),
		],
		entries: [],
		open: 0,
		waiting_cases: waitingOn(cases, app, path),
	}

	for (const { marks, round } of rounds) {
		for (const mark of marks) {
			if (mark.status === 'resolved') {
				state.check += 1
			} else if (mark.status !== 'approved') {
				state.open += 1
			}

			if (isOnPage(mark, app, path)) {
				state.entries.push({
					mark: {
						comment: mark.comment,
						element: mark.element,
						id: mark.id,
						mark: mark.mark,
						number: mark.number,
						status: mark.status,
					},
					round,
				})
			}
		}
	}

	return state
}
