import { pageUrl } from './address.js'
import { locate } from './anchor.js'
import { framedIn } from './design.js'
import { visiblePart } from './geometry.js'

import type { Mark } from '../schema.js'

const KEY = 'react-reviewer:jump'
const HASH = '#react-reviewer='
const TIMEOUT_MS = 10_000
const STEP_MS = 200

/** Goes to the address of a mark or a case. True when the page is already there. */
export function goTo(url: string, key: string): boolean {
	const target = new URL(url, window.location.origin)

	if (target.href === pageUrl()) {
		return true
	}

	if (target.origin === window.location.origin) {
		sessionStorage.setItem(KEY, key)
	} else {
		// Another app has another storage: the request goes in the address and is removed on arrival.
		target.hash = `${HASH.slice(1)}${encodeURIComponent(key)}`

		// The Design keeps one app in each frame: another one opens in its place.
		if (framedIn()) {
			window.open(target, '_top')

			return false
		}
	}

	const here = new URL(window.location.href)
	const onlyHashChanges =
		target.origin === here.origin &&
		target.pathname === here.pathname &&
		target.search === here.search
	window.location.assign(target)

	if (onlyHashChanges) {
		window.location.reload()
	}

	return false
}

/**
 * The request that brought the page here. It is kept until arrival, because the
 * app may reload on the way to renew the session.
 */
export function pendingJump(): string | null {
	const { hash, pathname, search } = window.location

	try {
		if (hash.startsWith(HASH)) {
			window.history.replaceState(window.history.state, '', pathname + search)
			sessionStorage.setItem(KEY, decodeURIComponent(hash.slice(HASH.length)))
		}

		return sessionStorage.getItem(KEY)
	} catch {
		return null
	}
}

export function forgetJump(): void {
	try {
		sessionStorage.removeItem(KEY)
	} catch {
		// Without storage, there was no request.
	}
}

function query(selector: string): Element | null {
	try {
		return document.querySelector(selector)
	} catch {
		return null
	}
}

export type Arrival =
	| {
			element: Element
			type: 'found'
	  }
	| {
			type: 'cancelled' | 'missing' | 'scrolled'
	  }

/** Scrolls back and waits for the element to appear while the page loads. */
export async function arriveAt(
	mark: Mark,
	isCancelled: () => boolean,
): Promise<Arrival> {
	const deadline = Date.now() + TIMEOUT_MS
	const waiting = new Set(mark.scroll.containers)
	const onlyScroll = !mark.element

	while (!isCancelled()) {
		window.scrollTo(mark.scroll.window.x, mark.scroll.window.y)

		// Each panel scrolls once it has enough content to reach the point.
		for (const position of waiting) {
			const container = query(position.selector)

			if (
				container &&
				container.scrollHeight - container.clientHeight >= position.top - 1
			) {
				container.scrollLeft = position.left
				container.scrollTop = position.top
				waiting.delete(position)
			}
		}

		const element = locate(mark)?.element

		if (element) {
			if (!visiblePart(element)) {
				element.scrollIntoView({
					block: 'center',
				})
			}

			return {
				element,
				type: 'found',
			}
		}

		if (onlyScroll && waiting.size === 0) {
			return {
				type: 'scrolled',
			}
		}

		if (Date.now() > deadline) {
			return {
				type: onlyScroll ? 'scrolled' : 'missing',
			}
		}

		await new Promise((resolve) => {
			setTimeout(resolve, STEP_MS)
		})
	}

	return {
		type: 'cancelled',
	}
}
