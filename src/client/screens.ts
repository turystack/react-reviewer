import type { Entry } from './entries.js'
import { targetLabel } from './words.js'

import type { Mark } from '../schema.js'

export type Screen = {
	entries: Entry[]
	key: string
	/** Null in the notes, which belong to no screen. */
	route: string | null
	title: string
}

export type Here = {
	app: string
	path: string
}

const SEPARATOR = /\s+[·|–—-]\s+/u

function routeOf({ url }: Mark): string {
	try {
		return decodeURIComponent(new URL(url).pathname)
	} catch {
		// An address written by hand in the file: shown as it is.
		return url
	}
}

/** `/events/new` is "Events, new". An id says nothing: it stays in the route. */
function titleOfRoute(route: string): string {
	const words = route
		.split('/')
		.filter((part) => part && !/\d|_/u.test(part))
		.map((part) => part.replaceAll('-', ' '))
	const [first = '', ...others] = words
	const hasId = /\/[^/]*[\d_][^/]*$/u.test(route)
	const title = [
		first.charAt(0).toUpperCase() + first.slice(1),
		...others,
		...(first && hasId
			? [
					'detail',
				]
			: []),
	].join(', ')

	return title || (route === '/' ? 'Home' : route)
}

/**
 * The name of each screen. The page's title, without what every title of the app
 * repeats; an app that keeps the same title everywhere is named by its routes.
 */
function namesOf(marks: Mark[]): (mark: Mark) => string {
	const titles = new Map<string, Set<string>>()
	const routes = new Map<string, Set<string>>()

	for (const mark of marks) {
		titles.set(
			mark.app,
			(titles.get(mark.app) ?? new Set()).add(mark.page_title),
		)
		routes.set(mark.app, (routes.get(mark.app) ?? new Set()).add(routeOf(mark)))
	}

	return (mark) => {
		const known = [
			...(titles.get(mark.app) ?? []),
		].map((title) => title.split(SEPARATOR))

		if (known.length < 2) {
			return (routes.get(mark.app)?.size ?? 0) > 1
				? titleOfRoute(routeOf(mark))
				: mark.page_title || titleOfRoute(routeOf(mark))
		}

		const own = mark.page_title
			.split(SEPARATOR)
			.filter((part) => !known.every((parts) => parts.includes(part)))

		return own.join(', ') || titleOfRoute(routeOf(mark))
	}
}

/** The marks by screen: first the one on view, then the notes, which may cover several marks. */
export function screensOf(shown: Entry[], all: Entry[], here: Here): Screen[] {
	const nameOf = namesOf(all.map(({ mark }) => mark))
	const manyApps = new Set(all.map(({ mark }) => mark.app)).size > 1
	const screens = new Map<string, Screen>()

	for (const entry of shown) {
		const { mark } = entry
		const isNote = mark.scope.type === 'general'
		const route = routeOf(mark)
		const key = isNote ? '' : `${mark.app} ${route}`
		const screen = screens.get(key) ?? {
			entries: [],
			key,
			route: isNote ? null : manyApps ? `${mark.app} ${route}` : route,
			title: isNote ? 'General notes' : nameOf(mark),
		}
		screen.entries.push(entry)
		screens.set(key, screen)
	}

	const rank = ({ key }: Screen) =>
		key === `${here.app} ${here.path}` ? 0 : key === '' ? 1 : 2

	return [
		...screens.values(),
	].sort((left, right) => rank(left) - rank(right))
}

const plain = (text: string) =>
	text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** By number, or by any words: of the comment, the conversation, or the screen. */
export function search(entries: Entry[], query: string): Entry[] {
	const wanted = plain(query).split(/\s+/u).filter(Boolean)

	if (wanted.length === 0) {
		return entries
	}

	const nameOf = namesOf(entries.map(({ mark }) => mark))

	return entries.filter(({ mark }) => {
		const text = plain(
			[
				mark.comment,
				mark.created_by ?? '',
				targetLabel(mark),
				mark.scope.type === 'component' ? mark.scope.component : '',
				mark.mark ? `${nameOf(mark)} ${routeOf(mark)}` : 'general notes',
				mark.resolution?.summary ?? '',
				...mark.messages.map((message) => message.text),
			].join(' '),
		)

		return wanted.every(
			(word) =>
				text.includes(word) ||
				String(mark.number).startsWith(word.replace(/^#/u, '') || ' '),
		)
	})
}
