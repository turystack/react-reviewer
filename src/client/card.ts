import { screenshotUrl } from './api.js'
import { element, icon } from './dom.js'
import { type Entry, isOpen, keyOf } from './entries.js'
import { talkAbout, talkOf } from './talk.js'
import { thumbOf } from './thumb.js'
import {
	designLabel,
	roundLabel,
	STATUS_LABELS,
	targetLabel,
	whenLabel,
} from './words.js'

import type { Mark, MarkStatus } from '../schema.js'

export type CardHooks = {
	onCompare: (entry: Entry) => void
	/** Null goes back from the question. */
	onDelete: (entry: Entry, confirmed: boolean | null) => void
	onEdit: (entry: Entry) => void
	onJump: (entry: Entry) => void
	onReply: (entry: Entry) => void
	/** Keeps what is being typed, without drawing again. */
	onText: (name: string, text: string) => void
	onToggle: (entry: Entry) => void
}

export type CardView = {
	confirming: boolean
	/** The mark on view: gone to, being checked, or just edited. */
	current: boolean
	/** Why its place could not be reached. */
	missing: string | null
	open: boolean
	reply: string
}

type ButtonOptions = {
	class?: string
	expanded?: boolean
	/** Its accessible name, when the text alone does not say which mark. */
	label?: string
}

export const button = (
	content: string | SVGSVGElement,
	key: string,
	click: () => void,
	options: ButtonOptions = {},
) =>
	element(
		'button',
		{
			attributes: {
				'aria-expanded':
					options.expanded === undefined ? null : String(options.expanded),
				'aria-label': options.label,
				'data-key': key,
				title: typeof content === 'string' ? null : options.label,
				type: 'button',
			},
			class: options.class,
			on: {
				click,
			},
		},
		content,
	)

const BADGES: Record<
	MarkStatus,
	[
		string,
		'back' | 'check' | null,
	]
> = {
	approved: [
		' approved',
		'check',
	],
	open: [
		'',
		null,
	],
	reopened: [
		'',
		'back',
	],
	resolved: [
		' check',
		null,
	],
}

/** The number and how the mark stands, in one: by color, and by a drawing too. */
export function badgeOf({
	number,
	status,
}: Pick<Mark, 'number' | 'status'>): HTMLElement {
	const [className, drawing] = BADGES[status]

	return element(
		'span',
		{
			attributes: {
				title: STATUS_LABELS[status],
			},
			class: `badge${className}`,
		},
		drawing && icon(drawing),
		String(number),
		element(
			'span',
			{
				class: 'unseen',
			},
			`, ${STATUS_LABELS[status].toLowerCase()}`,
		),
	)
}

/** Whoever resolves asked something: the card opens by itself, for the answer. */
export const asksReply = ({ messages, status }: Mark) =>
	isOpen({
		status,
	}) && messages.at(-1)?.author === 'agent'

export const replyName = (entry: Entry) => `reply:${keyOf(entry)}`

function replyOf(entry: Entry, text: string, hooks: CardHooks): HTMLElement {
	const name = replyName(entry)
	const field = element('textarea', {
		attributes: {
			'aria-label': `Reply to mark ${entry.mark.number}`,
			'data-key': name,
			placeholder: 'Your reply',
			rows: '2',
		},
		on: {
			input: () => hooks.onText(name, field.value),
		},
	})
	field.value = text

	return element(
		'div',
		{
			class: 'reply',
		},
		field,
		element(
			'div',
			{
				class: 'foot',
			},
			element('span', {
				class: 'space',
			}),
			button('Reply', `send:${keyOf(entry)}`, () => hooks.onReply(entry), {
				class: 'main',
			}),
		),
	)
}

/** What was marked, when and by whom: a line that never grows. */
function metaOf({ mark, round }: Entry): HTMLElement {
	return element(
		'div',
		{
			attributes: {
				title: `${targetLabel(mark)}, ${new Date(mark.created_at).toLocaleString('en-US')}${mark.created_by ? `, ${mark.created_by}` : ''}, ${roundLabel(round)}`,
			},
			class: 'meta',
		},
		mark.mark &&
			element(
				'span',
				{
					class: 'what',
				},
				mark.scope.type === 'component'
					? `Every ${mark.scope.component}`
					: targetLabel(mark),
			),
		mark.design &&
			element(
				'span',
				{
					attributes: {
						title: designLabel(mark.design),
					},
				},
				'Design',
			),
		element('span', {}, whenLabel(mark.created_at)),
		mark.created_by &&
			element(
				'span',
				{
					class: 'by',
				},
				mark.created_by.split(' ')[0] ?? '',
			),
	)
}

function actionsOf(
	entry: Entry,
	view: CardView,
	hooks: CardHooks,
): (HTMLElement | false)[] {
	const { mark } = entry
	const { number, status } = mark
	const key = keyOf(entry)

	if (view.confirming) {
		return [
			element(
				'div',
				{
					class: 'sure',
				},
				element('span', {}, 'Delete this mark?'),
				button('Keep', `keep:${key}`, () => hooks.onDelete(entry, null)),
				button(
					'Really delete',
					`delete:${key}`,
					() => hooks.onDelete(entry, true),
					{
						class: 'danger',
					},
				),
			),
		]
	}

	return [
		metaOf(entry),
		element(
			'div',
			{
				class: 'tools',
			},
			isOpen(mark) &&
				button(icon('edit'), `edit:${key}`, () => hooks.onEdit(entry), {
					class: 'square',
					label: `Edit mark ${number}`,
				}),
			button(
				icon('trash'),
				`delete:${key}`,
				() => hooks.onDelete(entry, false),
				{
					class: 'square',
					label: `Delete mark ${number}`,
				},
			),
		),
		status === 'resolved' &&
			button('Check', `compare:${key}`, () => hooks.onCompare(entry), {
				class: 'check',
				label: `Check mark ${number}`,
			}),
		status === 'approved' &&
			button('Before and after', `compare:${key}`, () =>
				hooks.onCompare(entry),
			),
		button(icon('chevron'), `toggle:${key}`, () => hooks.onToggle(entry), {
			class: 'square toggle',
			expanded: view.open,
			label: `${view.open ? 'Hide' : 'Show'} details of mark ${number}`,
		}),
	]
}

/** The details: where it reaches, everything said, and the answer when one is due. */
function moreOf(entry: Entry, view: CardView, hooks: CardHooks): HTMLElement {
	const { mark, round } = entry
	const { scope, screenshots } = mark

	return element(
		'div',
		{
			class: 'more',
		},
		view.missing &&
			element(
				'p',
				{
					class: 'error',
				},
				view.missing,
			),
		view.missing &&
			screenshots.screen &&
			element('img', {
				attributes: {
					alt: `The screen when mark ${mark.number} was made`,
					src: screenshotUrl(round, screenshots.screen),
				},
			}),
		element(
			'div',
			{
				class: 'facts small',
			},
			element('span', {}, targetLabel(mark)),
			scope.type === 'component' &&
				element('span', {}, `Everywhere ${scope.component} is used`),
			element('span', {}, roundLabel(round)),
			mark.created_by && element('span', {}, mark.created_by),
			mark.design && element('span', {}, designLabel(mark.design)),
		),
		talkOf(talkAbout(mark)),
		asksReply(mark) && replyOf(entry, view.reply, hooks),
	)
}

/**
 * A mark in the list. The whole card goes to its place on the screen; a note
 * has none, so it opens the details.
 */
export function cardOf(
	entry: Entry,
	view: CardView,
	hooks: CardHooks,
): HTMLElement {
	const { mark } = entry
	const key = keyOf(entry)
	const cover = mark.mark
		? button('', `jump:${key}`, () => hooks.onJump(entry), {
				class: 'cover',
				label: `Go to it: ${mark.comment}`,
			})
		: button('', `cover:${key}`, () => hooks.onToggle(entry), {
				class: 'cover',
			})

	if (!mark.mark) {
		// The arrow does the same, by keyboard too.
		cover.tabIndex = -1
		cover.ariaHidden = 'true'
	} else {
		cover.title = 'Go to it'
	}

	return element(
		'article',
		{
			attributes: {
				'aria-current': view.current ? 'true' : null,
				'data-entry': key,
			},
			class: `card mark${view.open ? ' open' : ''}${view.current ? ' focused' : ''}`,
		},
		cover,
		badgeOf(mark),
		thumbOf(entry),
		element(
			'div',
			{
				class: 'body',
			},
			element(
				'p',
				{
					class: 'text',
				},
				mark.comment,
			),
			element(
				'div',
				{
					class: 'row',
				},
				...actionsOf(entry, view, hooks),
			),
		),
		view.open && moreOf(entry, view, hooks),
	)
}
