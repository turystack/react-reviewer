import { screenshotUrl } from './api.js'
import { badgeOf, button } from './card.js'
import { keepTabInside } from './composer.js'
import { element, icon } from './dom.js'
import type { Entry } from './entries.js'
import { talkAbout, talkOf } from './talk.js'
import { targetLabel } from './words.js'

export type ViewerHooks = {
	onApprove: () => void
	onClose: () => void
	onReopen: (comment: string) => void
	/** Keeps what is being typed: closing does not lose it. */
	onText: (text: string) => void
}

/** Before and after side by side, with the decision below. */
export function createViewer(
	{ mark, round }: Entry,
	text: string,
	hooks: ViewerHooks,
): HTMLElement {
	const figure = (caption: string, name: string) => {
		const image = element('img', {
			attributes: {
				alt: caption,
				src: screenshotUrl(round, name),
			},
		})
		image.addEventListener('error', () =>
			image.replaceWith(
				element(
					'p',
					{
						class: 'empty',
					},
					'This screenshot is not in the folder of the round.',
				),
			),
		)

		return element('figure', {}, element('figcaption', {}, caption), image)
	}
	const before =
		mark.screenshots.screen &&
		element('div', {}, figure('Before', mark.screenshots.screen))
	const after = (mark.resolution?.screens ?? []).map(({ screenshot, title }) =>
		figure(title ? `After, ${title}` : 'After', screenshot),
	)
	const comment = element('textarea', {
		attributes: {
			'aria-label': 'What is still missing',
			'data-key': 'reopen',
			placeholder: 'What is still missing?',
			rows: '2',
		},
		on: {
			input: () => hooks.onText(comment.value),
		},
	})
	comment.value = text
	const problem = element('p', {
		attributes: {
			role: 'alert',
		},
		class: 'error',
	})
	const reopen = () => {
		if (!comment.value.trim()) {
			problem.textContent = 'Say what is still missing to reopen it.'
			comment.focus()

			return
		}

		hooks.onReopen(comment.value.trim())
	}

	const node: HTMLElement = element(
		'section',
		{
			attributes: {
				'aria-label': `Mark ${mark.number}, before and after`,
				role: 'dialog',
				tabindex: '-1',
			},
			class: 'surface viewer',
			on: {
				keydown: (event) => {
					if (event.key === 'Escape') {
						event.preventDefault()
						hooks.onClose()
					} else {
						keepTabInside(event, node)
					}
				},
			},
		},
		element(
			'header',
			{},
			badgeOf(mark),
			element(
				'div',
				{},
				element('h2', {}, mark.comment),
				element(
					'p',
					{
						class: 'small',
					},
					targetLabel(mark),
				),
			),
			button(icon('close'), 'close', hooks.onClose, {
				class: 'square',
				label: 'Close',
			}),
		),
		element(
			'div',
			{
				class: `compare${before ? '' : ' single'}`,
			},
			before,
			element(
				'div',
				{},
				...after,
				after.length === 0 &&
					element(
						'p',
						{
							class: 'empty',
						},
						'No screenshot was attached to the resolution.',
					),
			),
		),
		element(
			'div',
			{
				class: 'decide',
			},
			talkOf(talkAbout(mark)),
			mark.status === 'resolved' &&
				element(
					'div',
					{
						class: 'reply',
					},
					comment,
					element(
						'div',
						{
							class: 'foot',
						},
						problem,
						element('span', {
							class: 'space',
						}),
						button('Reopen', 'reopen:send', reopen, {
							class: 'quiet',
						}),
						button('Approve', 'approve', hooks.onApprove, {
							class: 'done',
						}),
					),
				),
		),
	)

	return node
}
