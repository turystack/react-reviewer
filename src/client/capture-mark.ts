import { pageUrl } from './address.js'
import {
	containerOf,
	coveredBy,
	describe,
	dialogOf,
	scrolledContainers,
} from './anchor.js'
import { pageBackground } from './canvas.js'
import { componentsAt, serverComponentsAt } from './components.js'
import { framedIn } from './design.js'
import { rectOf, rounded, viewport } from './geometry.js'

import type { NewMark, Rect } from '../schema.js'

export type BareMark = Omit<NewMark, 'comment' | 'scope'>

/** Light or dark by the background one sees, however the app switches it. */
export function pageTheme(): 'light' | 'dark' {
	const canvas = document.createElement('canvas')
	canvas.width = 1
	canvas.height = 1
	const context = canvas.getContext('2d', {
		willReadFrequently: true,
	})

	if (!context) {
		return 'light'
	}

	context.fillStyle = pageBackground()
	context.fillRect(0, 0, 1, 1)
	const [red = 255, green = 255, blue = 255] = context.getImageData(
		0,
		0,
		1,
		1,
	).data

	return red * 0.299 + green * 0.587 + blue * 0.114 < 128 ? 'dark' : 'light'
}

function context(app: string) {
	const design = framedIn()?.design

	return {
		app,
		...(design && {
			design,
		}),
		page_title: document.title,
		screen: {
			height: window.innerHeight,
			locale: document.documentElement.lang || navigator.language,
			pixel_ratio: window.devicePixelRatio,
			theme: pageTheme(),
			width: window.innerWidth,
		},
		scroll: {
			containers: scrolledContainers(),
			window: {
				x: Math.round(window.scrollX),
				y: Math.round(window.scrollY),
			},
		},
		url: pageUrl(),
	}
}

function inDocument(rect: Rect): Rect {
	return {
		...rect,
		x: rect.x + window.scrollX,
		y: rect.y + window.scrollY,
	}
}

function components(element: Element) {
	const onPage = componentsAt(element)
	const found = [
		...onPage,
		...serverComponentsAt(element).filter(
			({ name }) => !onPage.some((component) => component.name === name),
		),
	]

	return {
		component_files: Object.fromEntries(
			found.flatMap(({ file, name }) =>
				file
					? [
							[
								name,
								file,
							],
						]
					: [],
			),
		),
		components: found.map(({ name }) => name).slice(0, 60),
	}
}

export function markElement(
	app: string,
	element: Element,
	click: {
		x: number
		y: number
	} | null,
): BareMark {
	const rect = rectOf(element)

	return {
		...context(app),
		...components(element),
		element: describe(element),
		mark: {
			area_in_element: null,
			click_in_element: click && {
				x: Math.round(click.x - rect.x),
				y: Math.round(click.y - rect.y),
			},
			covers: [],
			in_document: rounded(inDocument(rect)),
			in_viewport: rounded(rect),
			mode: 'element',
		},
	}
}

export function markArea(app: string, area: Rect, host: Element): BareMark {
	const container = containerOf(area, host)
	const rect = rectOf(container)

	return {
		...context(app),
		...components(container),
		element: describe(container),
		mark: {
			area_in_element: rounded({
				...area,
				x: area.x - rect.x,
				y: area.y - rect.y,
			}),
			click_in_element: null,
			covers: coveredBy(area, container),
			in_document: rounded(inDocument(area)),
			in_viewport: rounded(area),
			mode: 'area',
		},
	}
}

export function markPage(app: string): BareMark {
	const dialog = [
		...document.querySelectorAll('[role="dialog"]'),
	].at(-1)
	const root =
		(dialog && dialogOf(dialog)) ??
		document.querySelector('main') ??
		document.body

	return {
		...context(app),
		...components(root),
		element: null,
		mark: {
			area_in_element: null,
			click_in_element: null,
			covers: [],
			in_document: rounded(inDocument(viewport())),
			in_viewport: rounded(viewport()),
			mode: 'page',
		},
	}
}

export function generalNote(app: string): BareMark {
	return {
		...context(app),
		component_files: {},
		components: [],
		element: null,
		mark: null,
	}
}

/** Where the mark is now, from the element found again. */
export function markRect(mark: BareMark['mark'], element: Element): Rect {
	const rect = rectOf(element)
	const area = mark?.area_in_element

	return area
		? {
				...area,
				x: rect.x + area.x,
				y: rect.y + area.y,
			}
		: rect
}
