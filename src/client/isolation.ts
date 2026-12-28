import { handlersOf, type RoutedType } from './dom.js'

const POINTER_EVENTS = [
	'pointerdown',
	'pointerup',
	'pointermove',
	'pointerover',
	'pointerout',
	'pointerenter',
	'pointerleave',
	'pointercancel',
	'gotpointercapture',
	'lostpointercapture',
	'mousedown',
	'mouseup',
	'mousemove',
	'mouseover',
	'mouseout',
	'mouseenter',
	'mouseleave',
	'click',
	'dblclick',
	'auxclick',
	'contextmenu',
	'dragstart',
	'selectstart',
	'touchstart',
	'touchend',
	'touchmove',
	'touchcancel',
]
const KEY_EVENTS = [
	'keydown',
	'keyup',
	'keypress',
]
const TEXT_EVENTS = [
	'beforeinput',
	'input',
	'compositionstart',
	'compositionupdate',
	'compositionend',
	'copy',
	'cut',
	'paste',
	'wheel',
]
const FOCUS_EVENTS = [
	'focus',
	'blur',
	'focusin',
	'focusout',
]
/** Scrolling by touch still works while the page is frozen. */
const SCROLL_EVENTS = new Set([
	'touchstart',
	'touchend',
	'touchmove',
	'touchcancel',
])
const ROUTED = new Set<string>([
	'click',
	'input',
	'keydown',
] satisfies RoutedType[])

/** Only text fields and selects take focus from the mouse: a button does not take it from the page. */
function takesFocus(event: Event): boolean {
	const [target] = event.composedPath()

	return (
		target instanceof Element &&
		Boolean(
			target.closest('textarea, input[type="search"], select, [data-text]'),
		)
	)
}

type Page = {
	/** The shortcut that works with the page free too. True when it used the key. */
	onShortcut: (event: KeyboardEvent) => boolean
	/** The page's events while it is frozen. */
	onFrozenKey: (event: KeyboardEvent) => void
	onFrozenPointer: (event: PointerEvent) => void
}

export type Isolation = {
	destroy: () => void
	/** Frozen, the page gets no click, key or mouse leave. */
	setFrozen: (frozen: boolean) => void
	/** Moves the focus without the page noticing it left or came back. */
	silently: (work: () => void) => void
}

/**
 * Sits between the browser and the page. A page's dialogs trap the focus, close
 * on an outside click and vanish when the mouse leaves: here, in the window's
 * capture phase, before any listener of theirs, what belongs to the bar is
 * delivered to the bar and stops. The page never knows the bar was used.
 */
export function createIsolation(host: HTMLElement, page: Page): Isolation {
	let frozen = false
	let silent = false
	const heldKeys = new Set<string>()
	const aborter = new AbortController()

	function deliver(event: Event) {
		for (const node of event.composedPath()) {
			if (node === host) {
				return
			}

			const handler = handlersOf(node)?.[event.type as RoutedType] as
				| ((event: Event) => void)
				| undefined

			if (handler) {
				handler(event)

				return
			}
		}
	}

	function onPointer(event: Event) {
		if (event.target === host) {
			event.stopImmediatePropagation()

			if (event.type === 'mousedown' && !takesFocus(event)) {
				event.preventDefault()
			}

			if (ROUTED.has(event.type)) {
				deliver(event)
			}

			return
		}

		if (!frozen) {
			return
		}

		event.stopImmediatePropagation()

		if (event.cancelable && !SCROLL_EVENTS.has(event.type)) {
			event.preventDefault()
		}

		if (
			event.type === 'pointercancel' ||
			event.type === 'pointerdown' ||
			event.type === 'pointermove' ||
			event.type === 'pointerup'
		) {
			page.onFrozenPointer(event as PointerEvent)
		}
	}

	function onKey(event: KeyboardEvent) {
		// The page must not get the release of a key whose press it never saw.
		if (event.type !== 'keydown' && heldKeys.has(event.code)) {
			event.stopImmediatePropagation()

			if (event.type === 'keyup') {
				heldKeys.delete(event.code)
			}

			return
		}

		const fromHost = event.target === host

		if (event.type === 'keydown' && page.onShortcut(event)) {
			heldKeys.add(event.code)
			event.stopImmediatePropagation()
			event.preventDefault()

			return
		}

		if (fromHost) {
			event.stopImmediatePropagation()

			if (event.type === 'keydown') {
				heldKeys.add(event.code)
				deliver(event)
			}

			return
		}

		if (frozen) {
			event.stopImmediatePropagation()

			// Browser shortcuts, such as reload, keep working.
			if (event.metaKey || event.ctrlKey) {
				return
			}

			if (event.type === 'keydown') {
				heldKeys.add(event.code)
				event.preventDefault()
				page.onFrozenKey(event)
			}
		}
	}

	function onText(event: Event) {
		if (event.target === host) {
			event.stopImmediatePropagation()

			if (ROUTED.has(event.type)) {
				deliver(event)
			}
		}
	}

	function onFocus(event: Event) {
		if (event.target === window) {
			heldKeys.clear()

			return
		}

		const leavesTo = (event as FocusEvent).relatedTarget
		const leaving = event.type === 'blur' || event.type === 'focusout'

		if (event.target === host || silent || (leaving && leavesTo === host)) {
			event.stopImmediatePropagation()
		}
	}

	const listen = (types: string[], listener: (event: never) => void) => {
		for (const type of types) {
			window.addEventListener(type, listener as EventListener, {
				capture: true,
				passive: false,
				signal: aborter.signal,
			})
		}
	}

	listen(
		POINTER_EVENTS.filter((type) => !SCROLL_EVENTS.has(type)),
		onPointer,
	)
	listen(KEY_EVENTS, onKey)
	listen(
		TEXT_EVENTS.filter((type) => type !== 'wheel'),
		onText,
	)
	listen(FOCUS_EVENTS, onFocus)

	// Passive: the bar must not make the page scroll any slower.
	for (const [types, listener] of [
		[
			[
				...SCROLL_EVENTS,
			],
			onPointer,
		],
		[
			[
				'wheel',
			],
			onText,
		],
	] as const) {
		for (const type of types) {
			window.addEventListener(type, listener, {
				capture: true,
				passive: true,
				signal: aborter.signal,
			})
		}
	}

	return {
		destroy: () => aborter.abort(),
		setFrozen(value) {
			frozen = value
		},
		silently(work) {
			silent = true

			try {
				work()
			} finally {
				silent = false
			}
		},
	}
}
