import { pageUrl } from './address.js'

import { LOCAL_HOST } from '../local.js'
import type { DesignContext } from '../schema.js'

/**
 * A page that shows apps in frames, the Design, allows the bar in the one on
 * view by giving its `iframe` this attribute. The value is what the records say
 * about it, as JSON: `{ "scenarios": { … }, "session": "…" }`.
 */
export const FRAME = 'data-react-reviewer-frame'

const TYPE = 'react-reviewer:design'
/** How long the page's own bar waits for the one of a frame that is loading. */
const WAIT_MS = 3000

/** Which bar is on view: the one of the app in the frame, or the page's own. */
export type Side = 'app' | 'page'

/**
 * From the frame: `ask`, `ready`, `bye`, `page` and `arm`. From the page: `hello`,
 * `state` and `arm`.
 */
type Word = {
	design?: unknown
	say: 'arm' | 'ask' | 'bye' | 'hello' | 'page' | 'ready' | 'state'
	shown?: boolean
}

function wordOf({ data, origin }: MessageEvent): Word | null {
	return data?.type === TYPE &&
		URL.canParse(origin) &&
		LOCAL_HOST.test(new URL(origin).hostname)
		? (data as Word)
		: null
}

const send = (to: Window | null, word: Word, origin: string) =>
	to?.postMessage(
		{
			...word,
			type: TYPE,
		},
		origin,
	)

/* --- in the frame ------------------------------------------------------- */

export type Framed = {
	design: DesignContext
	shown: boolean
}

let framed: Framed | null = null
let parentOrigin = '*'

/** What the page around allows; null when there is none, or it said nothing. */
export const framedIn = () => framed

const text = (value: unknown, limit: number) => String(value).slice(0, limit)

function contextOf(value: unknown): DesignContext {
	const { scenarios, session, url } = (value ?? {}) as Partial<DesignContext>

	return {
		scenarios: Object.fromEntries(
			Object.entries(scenarios ?? {})
				.slice(0, 100)
				.map(([name, scenario]) => [
					text(name, 200),
					text(scenario, 200),
				]),
		),
		...(session
			? {
					session: text(session, 80),
				}
			: {}),
		url: text(url, 4000),
	}
}

/**
 * Asks the page around for permission, and listens to it from then on. Every
 * page the frame opens asks again, so following a link never loses it. A page
 * that does not allow it does not answer.
 */
export function joinDesign(hooks: { onArm?: () => void; onState: () => void }) {
	if (window.parent === window) {
		return
	}

	window.addEventListener('message', (event) => {
		const word = event.source === window.parent ? wordOf(event) : null

		if (word?.say === 'hello') {
			tellDesign('ask')
		} else if (word?.say === 'state') {
			parentOrigin = event.origin
			framed = {
				design: contextOf(word.design),
				shown: word.shown === true,
			}
			hooks.onState()
		} else if (word?.say === 'arm' && framed) {
			hooks.onArm?.()
		}
	})
	window.addEventListener('pagehide', () => tellDesign('bye'))
	tellDesign('ask')
}

export const tellDesign = (say: 'arm' | 'ask' | 'bye' | 'page' | 'ready') =>
	send(
		window.parent,
		{
			say,
		},
		parentOrigin,
	)

/* --- in the page around ------------------------------------------------- */

type Known = {
	origin: string | null
	ready: boolean
	sent: string
	waiting?: ReturnType<typeof setTimeout>
}

export type Frames = {
	/** Marks in the app, from a shortcut pressed outside of the frame. */
	arm: () => void
	/** Which bar is on view; null while there is no frame with one. */
	side: () => Side | null
	show: (side: Side) => void
	/** Looks at the frames again: the page may have shown another. */
	update: () => void
	/** Whether the page's bar gives its place to the one in the frame. */
	yields: () => boolean
}

function contextIn(frame: Element): object {
	try {
		return JSON.parse(frame.getAttribute(FRAME) || '{}')
	} catch {
		return {}
	}
}

export function createFrames(hooks: {
	onArm: () => void
	onChange: () => void
}): Frames {
	const frames = new Map<HTMLIFrameElement, Known>()
	let side: Side = 'app'
	let current: HTMLIFrameElement | null = null

	const known = () => (current ? frames.get(current) : undefined)

	function wait(frame: HTMLIFrameElement, entry: Known) {
		clearTimeout(entry.waiting)
		entry.waiting = setTimeout(() => {
			entry.waiting = undefined

			if (frame === current) {
				hooks.onChange()
			}
		}, WAIT_MS)
	}

	/** Tells the frame on view how things are, when that changed. */
	function tell(again = false) {
		const entry = known()

		if (!current || !entry?.origin) {
			return
		}

		const word: Word = {
			design: {
				...contextIn(current),
				url: pageUrl(),
			},
			say: 'state',
			shown: side === 'app',
		}
		const now = JSON.stringify(word)

		if (again || now !== entry.sent) {
			entry.sent = now
			send(current.contentWindow, word, entry.origin)
		}
	}

	function update() {
		const next = document.querySelector<HTMLIFrameElement>(`iframe[${FRAME}]`)

		if (next !== current) {
			current = next

			if (next && !frames.has(next)) {
				const entry: Known = {
					origin: null,
					ready: false,
					sent: '',
				}
				frames.set(next, entry)
				wait(next, entry)
				// It may have asked before anyone was here to answer. Nothing in it is private.
				send(
					next.contentWindow,
					{
						say: 'hello',
					},
					'*',
				)
			}

			for (const frame of frames.keys()) {
				if (!frame.isConnected) {
					frames.delete(frame)
				}
			}

			hooks.onChange()
		}

		tell()
	}

	window.addEventListener('message', (event) => {
		const word = wordOf(event)
		update()
		const entry = known()

		if (!word || !entry || !current || event.source !== current.contentWindow) {
			return
		}

		entry.origin = event.origin

		if (word.say === 'ask') {
			tell(true)
		} else if (word.say === 'ready') {
			entry.ready = true
			hooks.onChange()
		} else if (word.say === 'bye') {
			entry.ready = false
			wait(current, entry)
		} else if (word.say === 'page') {
			show('page')
		} else if (word.say === 'arm') {
			window.focus()
			hooks.onArm()
		}
	})

	function show(next: Side) {
		side = next
		tell()
		hooks.onChange()
	}

	return {
		arm() {
			const entry = known()

			if (current && entry?.origin) {
				current.focus()
				send(
					current.contentWindow,
					{
						say: 'arm',
					},
					entry.origin,
				)
			}
		},
		show,
		side: () => (known()?.ready ? side : null),
		update,
		yields: () => {
			const entry = known()

			return side === 'app' && Boolean(entry?.ready || entry?.waiting)
		},
	}
}
