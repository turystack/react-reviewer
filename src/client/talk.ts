import { element, icon } from './dom.js'
import { whenLabel } from './words.js'

import type { Mark } from '../schema.js'

export type Said = {
	at?: string | null
	/** The person's name in git. Without it, there was only one person. */
	name?: string
	text: string
	/** Who said it: a person, or whoever resolves. */
	who: 'agent' | 'person'
	/** In the place of the name, when it is more than something said. */
	title?: string
}

/** Everything said about a mark after its comment, in order: also the earlier attempts. */
export function talkAbout({
	messages,
	previous_resolutions: previous,
	resolution,
}: Mark): Said[] {
	const attempts = [
		...previous,
		...(resolution
			? [
					resolution,
				]
			: []),
	]
	const said: Said[] = [
		...messages.map(({ author, created_at: at, created_by: name, text }) => ({
			at,
			name,
			text,
			who: author === 'agent' ? ('agent' as const) : ('person' as const),
		})),
		...attempts.map(({ resolved_at: at, summary }) => ({
			at,
			text: summary,
			title: 'What was done',
			who: 'agent' as const,
		})),
	]
	const last = resolution ? said.at(-1) : undefined
	const time = (item: Said) =>
		// Without a date, the current resolution is still the last word.
		Date.parse(item.at ?? '') || (item === last ? Number.POSITIVE_INFINITY : 0)

	return said.sort((left, right) => {
		const [before, after] = [
			time(left),
			time(right),
		]

		return before === after ? 0 : before < after ? -1 : 1
	})
}

/** A conversation: people in a filled circle, the agent in a square. */
export function talkOf(said: Said[]): HTMLElement | null {
	return said.length === 0
		? null
		: element(
				'div',
				{
					class: 'talk',
				},
				...said.map(({ at, name, text, title, who }) =>
					element(
						'div',
						{
							class: `say ${who}`,
						},
						element(
							'span',
							{
								class: 'who',
							},
							icon(who),
						),
						element(
							'div',
							{},
							element(
								'b',
								{},
								title ?? (who === 'person' ? (name ?? 'You') : 'Agent'),
							),
							at &&
								element(
									'span',
									{
										class: 'small',
									},
									whenLabel(at),
								),
						),
						element(
							'p',
							{
								attributes: {
									'data-text': true,
								},
							},
							text,
						),
					),
				),
			)
}
