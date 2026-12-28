import type { Side } from './design.js'
import { element, icon, positionIcon } from './dom.js'
import { isAtTop } from './place.js'
import { CASES_LABEL, marksCount } from './words.js'

import type { Position } from '../positions.js'

export type BarView = {
	armed: boolean
	canFinish: boolean
	check: number
	folded: boolean
	menuOpen: boolean
	open: number
	/** What is open beside the bar. */
	panel: 'cases' | 'list' | null
	position: Position
	/** In the Design, which of the two bars this is; null anywhere else. */
	side: Side | null
	/** Cases waiting on this screen; null hides the button. */
	waitingCases: number | null
}

export type BarHooks = {
	onArm: () => void
	onCases: () => void
	onDisarm: () => void
	onFinish: () => void
	onFold: (folded: boolean) => void
	onList: () => void
	onMenu: () => void
	onNote: () => void
	onPage: () => void
	onSide: (side: Side) => void
}

const button = (
	label: string,
	click: () => void,
	options: {
		class?: string
		disabled?: boolean
		expanded?: boolean
		hotkey?: string
		title?: string
	} = {},
) =>
	element(
		'button',
		{
			attributes: {
				'aria-expanded':
					options.expanded === undefined ? null : String(options.expanded),
				disabled: options.disabled,
				title: options.title,
				type: 'button',
			},
			class: options.class,
			on: {
				click,
			},
		},
		label,
		options.hotkey && element('kbd', {}, options.hotkey),
	)

const iconButton = (
	drawing: SVGSVGElement,
	label: string,
	click: () => void,
	attributes: Record<string, string> = {},
) =>
	element(
		'button',
		{
			attributes: {
				'aria-label': label,
				title: label,
				type: 'button',
				...attributes,
			},
			class: 'square',
			on: {
				click,
			},
		},
		drawing,
	)

function foldedContent({ check, open }: BarView, { onFold }: BarHooks) {
	return [
		element(
			'button',
			{
				attributes: {
					'aria-label': `Open the review bar, ${marksCount(open).toLowerCase()} open, ${check} to check`,
					title: 'Open the review bar',
					type: 'button',
				},
				on: {
					click: () => onFold(false),
				},
			},
			icon('target'),
			open + check > 0 &&
				element(
					'span',
					{
						class: `badge${check > 0 ? ' check' : ''}`,
					},
					String(check || open),
				),
		),
	]
}

function armedContent({ onDisarm, onPage }: BarHooks) {
	return [
		element(
			'span',
			{
				class: 'hint',
			},
			'Click an element or drag an area',
		),
		button('Whole page', onPage, {
			class: 'quiet',
			hotkey: 'P',
		}),
		button('Exit', onDisarm, {
			hotkey: 'Esc',
		}),
	]
}

function casesButton(waiting: number, expanded: boolean, click: () => void) {
	const label = (length: keyof typeof CASES_LABEL) =>
		element(
			'span',
			{
				class: length,
			},
			CASES_LABEL[length],
		)

	return element(
		'button',
		{
			attributes: {
				'aria-expanded': String(expanded),
				'aria-label': `${CASES_LABEL.full}, ${waiting} waiting on this screen`,
				title: 'What this screen does, for you to answer',
				type: 'button',
			},
			on: {
				click,
			},
		},
		label('full'),
		label('short'),
		waiting > 0 &&
			element(
				'span',
				{
					class: 'badge',
				},
				String(waiting),
			),
	)
}

const SIDES: [
	Side,
	string,
	string,
][] = [
	[
		'app',
		'App',
		'Mark the app in the frame',
	],
	[
		'page',
		'Design page',
		'Mark the page around the app',
	],
]

/** One bar at a time: this says which one it is, and changes to the other. */
const sides = (current: Side, onSide: BarHooks['onSide']) =>
	element(
		'div',
		{
			attributes: {
				'aria-label': 'What to mark',
				role: 'group',
			},
			class: 'sides',
		},
		...SIDES.map(([side, label, title]) =>
			element(
				'button',
				{
					attributes: {
						'aria-pressed': String(side === current),
						title,
						type: 'button',
					},
					on: {
						click: () => onSide(side),
					},
				},
				label,
			),
		),
	)

function restingContent(
	{
		canFinish,
		check,
		menuOpen,
		open,
		panel,
		position,
		side,
		waitingCases,
	}: BarView,
	{
		onArm,
		onCases,
		onFinish,
		onFold,
		onList,
		onMenu,
		onNote,
		onSide,
	}: BarHooks,
) {
	return [
		side && sides(side, onSide),
		button('Review', onArm, {
			class: 'main',
			hotkey: /Mac/u.test(navigator.userAgent) ? '⌥R' : 'Alt+R',
		}),
		element(
			'span',
			{
				class: 'count',
			},
			element('strong', {}, marksCount(open)),
			check > 0 && ` · ${check} to check`,
		),
		button('List', onList, {
			expanded: panel === 'list',
		}),
		waitingCases !== null &&
			casesButton(waitingCases, panel === 'cases', onCases),
		button('Note', onNote, {
			title: 'A note about the whole product',
		}),
		button('Done', onFinish, {
			disabled: !canFinish,
			title: 'Close this round of marks',
		}),
		iconButton(positionIcon(position), 'Move the bar', onMenu, {
			'aria-expanded': String(menuOpen),
			'aria-haspopup': 'menu',
			'data-move': '',
		}),
		iconButton(
			icon(isAtTop(position) ? 'chevronUp' : 'chevron'),
			'Fold the bar',
			() => onFold(true),
		),
	]
}

export function createBar(view: BarView, hooks: BarHooks): HTMLElement {
	return element(
		'div',
		{
			attributes: {
				'aria-label': 'Screen review',
				role: 'toolbar',
			},
			class: `surface bar${view.folded ? ' folded' : ''}`,
		},
		...(view.armed
			? armedContent(hooks)
			: view.folded
				? foldedContent(view, hooks)
				: restingContent(view, hooks)),
	)
}
