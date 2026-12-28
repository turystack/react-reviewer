import type { Case, CaseChange, CasesState, NewCase } from '../case-schema.js'
import type {
	Mark,
	MarkChange,
	NewMark,
	PageState,
	ReviewState,
} from '../schema.js'

const BASE = '/@react-reviewer'

async function request<T>(
	path: string,
	method = 'GET',
	body?: unknown,
): Promise<T> {
	let response: Response

	try {
		response = await fetch(`${BASE}/${path}`, {
			...(body === undefined
				? {}
				: {
						body: JSON.stringify(body),
						headers: {
							'Content-Type': 'application/json',
						},
					}),
			method,
		})
	} catch {
		throw new Error('The dev server did not answer. Try again.')
	}

	const answer = await response.json().catch(() => null)

	if (!response.ok) {
		throw new Error(
			answer?.message ?? `The server refused the request (${response.status}).`,
		)
	}

	return answer as T
}

export type Screenshots = {
	crop: string | null
	screen: string | null
}

const screenQuery = (app: string, path: string) =>
	new URLSearchParams({
		app,
		path,
	})

const markPath = (round: string, id: string) => `marks/${round}/${id}`

const casePath = (...parts: string[]) =>
	[
		'cases',
		...parts,
	]
		.map(encodeURIComponent)
		.join('/')

export const api = {
	addCase: (file: string, entry: NewCase) =>
		request<Case>(casePath(file), 'POST', entry),
	answerCase: (file: string, id: string, change: CaseChange) =>
		request<Case>(casePath(file, id), 'PATCH', change),
	/** Every case of the project, with the ones of this screen marked. */
	cases: (app: string, path: string) =>
		request<CasesState>(`cases?${screenQuery(app, path)}`),
	change: (round: string, id: string, change: MarkChange) =>
		request<Mark>(markPath(round, id), 'PATCH', change),
	create: (mark: NewMark, screenshots: Screenshots) =>
		request<{
			mark: Mark
			round: string
		}>('marks', 'POST', {
			mark,
			screenshots,
		}),
	finish: () =>
		request<{
			marks: number
		}>('finish', 'POST', {}),
	/** What the bar shows while nothing is open: counts, and this page's marks. */
	page: (app: string, path: string) =>
		request<PageState>(`page?${screenQuery(app, path)}`),
	remove: (round: string, id: string) =>
		request<object>(markPath(round, id), 'DELETE', {}),
	removeCase: (file: string, id: string) =>
		request<object>(casePath(file, id), 'DELETE', {}),
	/** Every mark of every round, whole. Only asked for when one is opened. */
	rounds: () => request<ReviewState>('rounds'),
}

export const screenshotUrl = (round: string, name: string) =>
	`${BASE}/files/${round}/${name}`

type HotContext = {
	on: (event: string, listener: () => void) => void
}

/** Rides on the connection Vite already keeps with the page. Next has none. */
export async function onDiskChange(listener: () => void): Promise<void> {
	if (document.querySelector('[data-react-reviewer-gate][data-changes]')) {
		return
	}

	try {
		const client = '/@vite/client'
		const { createHotContext } = (await import(/* @vite-ignore */ client)) as {
			createHotContext: (owner: string) => HotContext
		}

		createHotContext(`${BASE}/client/client.js`).on(
			'react-reviewer:changed',
			listener,
		)
	} catch {
		// Without the connection, it reads again when the window gets the focus back.
	}
}
