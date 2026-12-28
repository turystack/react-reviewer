import type { Position } from '../positions.js'

/** The bar's events that go through the window and are delivered by `isolation.ts`. */
type RoutedEvents = {
	click: MouseEvent
	input: InputEvent
	keydown: KeyboardEvent
}

export type RoutedType = keyof RoutedEvents

type Handlers = {
	[Type in RoutedType]?: (event: RoutedEvents[Type]) => void
}

const registry = new WeakMap<EventTarget, Handlers>()

export function handlersOf(target: EventTarget): Handlers | undefined {
	return registry.get(target)
}

type Child = Node | string | null | undefined | false

type Properties = {
	attributes?: Record<string, string | boolean | null | undefined>
	class?: string
	on?: Handlers
}

function applyProperties(node: Element, properties: Properties) {
	if (properties.class) {
		node.setAttribute('class', properties.class)
	}

	for (const [name, value] of Object.entries(properties.attributes ?? {})) {
		if (value === true) {
			node.setAttribute(name, '')
		} else if (value !== false && value !== null && value !== undefined) {
			node.setAttribute(name, value)
		}
	}

	if (properties.on) {
		registry.set(node, properties.on)
	}
}

export function element<Tag extends keyof HTMLElementTagNameMap>(
	tag: Tag,
	properties: Properties = {},
	...children: Child[]
): HTMLElementTagNameMap[Tag] {
	const node = document.createElement(tag)
	applyProperties(node, properties)
	node.append(
		...children.filter(
			(child): child is Node | string => Boolean(child) || child === '',
		),
	)

	return node
}

const ICONS = {
	agent: 'M5 5.5h14v13H5zM8.5 10l2.5 2-2.5 2M13 14h2.5',
	back: 'M9 8L5 12l4 4M5 12h10a4 4 0 0 1 0 8h-2',
	check: 'M5 12.5l4.5 4.5L19 7.5',
	chevron: 'M6 9l6 6 6-6',
	chevronUp: 'M6 15l6-6 6 6',
	close: 'M6 6l12 12M18 6L6 18',
	edit: 'M4.5 19.5l1-4L16 5l3 3L8.5 18.5l-4 1z',
	go: 'M8 16l8-8M9 8h7v7',
	image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9h.01',
	note: 'M5 4h14v11l-5 5H5zM14 20v-5h5',
	person:
		'M12 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5.5 19.5c.6-3.4 3.2-5 6.5-5s5.9 1.6 6.5 5',
	search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8',
	target: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M12 10v4M10 12h4',
	trash: 'M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5',
}

function drawing(className: string, ...lines: string[]): SVGSVGElement {
	const namespace = 'http://www.w3.org/2000/svg'
	const svg = document.createElementNS(namespace, 'svg')
	svg.setAttribute('viewBox', '0 0 24 24')
	svg.setAttribute('aria-hidden', 'true')
	svg.setAttribute('class', className)
	svg.append(
		...lines.map((line) => {
			const path = document.createElementNS(namespace, 'path')
			path.setAttribute('d', line)

			return path
		}),
	)

	return svg
}

export const icon = (name: keyof typeof ICONS) => drawing('icon', ICONS[name])

const SCREEN =
	'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z'
const BARS: Record<Position, string> = {
	bottom: 'M10 15.5h4',
	'bottom-left': 'M7.5 15.5h4',
	'bottom-right': 'M12.5 15.5h4',
	'top-left': 'M7.5 8.5h4',
	'top-right': 'M12.5 8.5h4',
}

/** A small screen, with the bar at its place. */
export const positionIcon = (position: Position) =>
	drawing('icon position', SCREEN, BARS[position])
