import { roleOf } from './anchor.js'
import { rectOf, union, viewport, visiblePart } from './geometry.js'

import type { Rect } from '../schema.js'

/**
 * The part of React's internal tree the bar reads. It is not a public contract:
 * anything here may be missing, and the mark still stands without components.
 */
type Fiber = {
	_debugOwner?: Fiber | ServerOwner | null
	_debugStack?: {
		stack?: string
	} | null
	child: Fiber | null
	return: Fiber | null
	sibling: Fiber | null
	stateNode: unknown
	tag: number
	type: unknown
}

/** What React says of a component that ran on the server. */
type ServerOwner = {
	env: string
	name: string
}

export type Matches = {
	total: number
	visible: Rect[]
}

export type ComponentMatch = {
	/** The file's path on the dev server, when known. */
	file: string | null
	/** "Button", "Table", "Dialog"… by what the component draws. */
	kind: string
	name: string
	/** The equal ones on this page, and the visible part of each. */
	matches: () => Matches
}

const HOST_ROOT = 3
const HOST_COMPONENT = 5
const LIBRARY_PATH = /\/node_modules\/|\/\.vite\/|\/@react-refresh|^node:/u
/** Router and React parts that do not say which file they came from. */
const LIBRARY_NAMES =
	/^(Await|CatchBoundary|CatchNotFound|ClientOnly|ErrorBoundary|Fragment|Lazy|Match|Matches|Navigate|Outlet|Route|Router|RouterProvider|SafeFragment|Suspense|Transitioner|.*(Boundary|Context|Provider|Consumer)(Impl|Inner)?|(Match|Matches|Outlet|Router).*(Impl|Inner))$/u
/** What Next puts around every page. In its bundles, the file does not tell. */
const NEXT_NAMES =
	/^(AppRouter|Client(Page|Segment)Root|ErrorBoundaryHandler|HistoryUpdater|HotReload|(Inner|Outer)LayoutRouter|(Inner)?ScrollHandler|LinkComponent|RenderFromTemplateContext|Segment\w+Node|(Server)?Root)$/u

/** How React writes a place in a chunk that Next ran on the server. */
const SERVER_PLACE =
	/about:\/\/React\/Server\/file:\/\/\S+?\/server\/([^\s?]+\.js)(?:\?\d+)?(:\d+:\d+)\)?$/u

const KINDS: Record<string, string> = {
	alertdialog: 'Dialog',
	article: 'Card',
	banner: 'Header',
	button: 'Button',
	checkbox: 'Checkbox',
	combobox: 'Field',
	dialog: 'Dialog',
	form: 'Form',
	heading: 'Heading',
	img: 'Image',
	link: 'Link',
	list: 'List',
	listitem: 'Item',
	main: 'Page',
	menu: 'Menu',
	menuitem: 'Menu item',
	navigation: 'Navigation',
	radio: 'Option',
	row: 'Row',
	searchbox: 'Field',
	switch: 'Switch',
	tab: 'Tab',
	table: 'Table',
	textbox: 'Field',
}

function fiberOf(element: Element): Fiber | null {
	const key = Object.keys(element).find((name) =>
		name.startsWith('__reactFiber$'),
	)

	return key ? (element as unknown as Record<string, Fiber>)[key] : null
}

function nearestFiber(element: Element): Fiber | null {
	for (
		let current: Element | null = element;
		current;
		current = current.parentElement
	) {
		const fiber = fiberOf(current)

		if (fiber) {
			return fiber
		}
	}

	return null
}

type Named = {
	displayName?: unknown
	name?: unknown
	render?: unknown
	type?: unknown
}

/** `memo` and `forwardRef` wrap the function: the name is inside. */
function componentName(type: unknown): string | null {
	if (typeof type === 'function') {
		const { displayName, name } = type as Named

		return typeof displayName === 'string' && displayName
			? displayName
			: typeof name === 'string'
				? name
				: null
	}

	if (type && typeof type === 'object') {
		const { displayName, render, type: inner } = type as Named

		return typeof displayName === 'string' && displayName
			? displayName
			: componentName(render ?? inner)
	}

	return null
}

/**
 * Where the JSX was written: in the function of its own component, or else in
 * the first file of the stack that is not React itself. A bundle has many files
 * in one address, so there the line and the column go with it.
 */
function writtenIn(fiber: Fiber, component: string | null): string | null {
	const stack = fiber._debugStack?.stack?.split('\n').slice(1) ?? []
	const own = stack.filter((line) =>
		line.trim().startsWith(`at ${component} (`),
	)
	const lines = [
		...own,
		...stack,
	]

	for (const line of lines) {
		const [, chunk, spot] = SERVER_PLACE.exec(line.trim()) ?? []

		if (chunk) {
			return `/_next/server/${decodeURIComponent(chunk)}${spot}`
		}

		const [, url, place = ''] =
			/\(?((?:https?|file):\/\/[^\s)]+?)((?::\d+)*)\)?$/u.exec(line.trim()) ??
			[]

		if (url && !/jsx-(dev-)?runtime|react-stack/u.test(url)) {
			const path = decodeURIComponent(new URL(url).pathname)

			return path.startsWith('/_next/') ? path + place : path
		}
	}

	return null
}

/**
 * The file the component was written in. React only says where each element was
 * created; what a component creates in its own body reveals its file.
 */
function fileOf(component: Fiber): string | null {
	const queue: Fiber[] = component.child
		? [
				component.child,
			]
		: []

	for (let visited = 0; queue.length > 0 && visited < 120; visited += 1) {
		const fiber = queue.shift() as Fiber
		const owner = fiber._debugOwner

		if (owner && 'type' in owner && owner.type === component.type) {
			return writtenIn(fiber, componentName(component.type))
		}

		if (fiber.sibling) {
			queue.push(fiber.sibling)
		}

		if (fiber.child) {
			queue.push(fiber.child)
		}
	}

	return null
}

function isLibraryName(name: string): boolean {
	return (
		!/^[A-Z][A-Za-z0-9]{3,}$/u.test(name) ||
		!/[a-z]{2}/u.test(name) ||
		LIBRARY_NAMES.test(name) ||
		('__next_f' in window && NEXT_NAMES.test(name))
	)
}

function hostElements(component: Fiber): Element[] {
	const elements: Element[] = []
	const visit = (first: Fiber | null) => {
		for (let fiber = first; fiber; fiber = fiber.sibling) {
			if (fiber.tag === HOST_COMPONENT && fiber.stateNode instanceof Element) {
				elements.push(fiber.stateNode)
			} else {
				visit(fiber.child)
			}
		}
	}
	visit(component.child)

	return elements
}

function rootOf(fiber: Fiber): Fiber | null {
	let current = fiber

	while (current.return) {
		current = current.return
	}

	return current.tag === HOST_ROOT
		? ((
				current.stateNode as {
					current?: Fiber
				} | null
			)?.current ?? current)
		: null
}

function sameType(root: Fiber, type: unknown): Fiber[] {
	const found: Fiber[] = []
	const stack: Fiber[] = [
		root,
	]

	while (stack.length > 0) {
		const fiber = stack.pop() as Fiber

		if (fiber.type === type) {
			found.push(fiber)
		}

		if (fiber.sibling) {
			stack.push(fiber.sibling)
		}

		if (fiber.child) {
			stack.push(fiber.child)
		}
	}

	return found
}

function matchesOf(element: Element, type: unknown): Matches {
	const fiber = nearestFiber(element)
	const root = fiber && rootOf(fiber)
	const drawn = (root ? sameType(root, type) : [])
		.map(hostElements)
		.filter((elements) => union(elements.map(rectOf)))

	return {
		total: drawn.length,
		visible: drawn.flatMap((elements) => {
			const part = union(elements.flatMap((item) => visiblePart(item) ?? []))

			return part ?? []
		}),
	}
}

const areaOf = ({ height, width }: Rect) => height * width

function kindOf(component: Fiber): string {
	const [first, ...rest] = hostElements(component)

	if (!first) {
		return 'Block'
	}

	const role = roleOf(first)

	if (rest.length === 0 && KINDS[role]) {
		return KINDS[role]
	}

	const rect = union(hostElements(component).map(rectOf))
	const table = first.querySelector('table')

	if (rect && table && areaOf(rectOf(table)) > areaOf(rect) * 0.6) {
		return 'Table'
	}

	return rect && areaOf(rect) > areaOf(viewport()) * 0.5 ? 'Screen' : 'Block'
}

/** The components around a point, from the smallest to the largest. */
export function componentsAt(element: Element): ComponentMatch[] {
	try {
		const matches: ComponentMatch[] = []
		const seen = new Set<string>()

		for (
			let fiber = nearestFiber(element)?.return ?? null;
			fiber;
			fiber = fiber.return
		) {
			const { type } = fiber
			const name = componentName(type)

			if (!name || seen.has(name) || isLibraryName(name)) {
				continue
			}

			const file = fileOf(fiber)

			if (file && LIBRARY_PATH.test(file)) {
				continue
			}

			// The mark keeps the name: `memo` around `forwardRef` has it twice.
			seen.add(name)
			matches.push({
				file,
				kind: kindOf(fiber),
				matches: () => matchesOf(element, type),
				name,
			})
		}

		return matches
	} catch {
		return []
	}
}

/**
 * The components that ran on the server: they have no place in the page's tree,
 * only their name on what they drew. From the smallest to the largest.
 */
export function serverComponentsAt(
	element: Element,
): Pick<ComponentMatch, 'file' | 'name'>[] {
	const found = new Map<string, string | null>()

	for (let fiber = nearestFiber(element); fiber; fiber = fiber.return) {
		const owner = fiber._debugOwner

		if (owner && 'env' in owner && !isLibraryName(owner.name)) {
			found.set(
				owner.name,
				found.get(owner.name) ?? writtenIn(fiber, owner.name),
			)
		}
	}

	return [
		...found,
	].map(([name, file]) => ({
		file,
		name,
	}))
}
