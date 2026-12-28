import { element, positionIcon } from './dom.js'

import { POSITIONS, type Position } from '../positions.js'

const LABELS: Record<Position, string> = {
	bottom: 'Bottom',
	'bottom-left': 'Bottom left',
	'bottom-right': 'Bottom right',
	'top-left': 'Top left',
	'top-right': 'Top right',
}

const STEPS: Record<string, number> = {
	ArrowDown: 1,
	ArrowLeft: -1,
	ArrowRight: 1,
	ArrowUp: -1,
}

/** The five places the bar can sit, each drawn as a small screen. */
export function createPositionMenu(
	current: Position,
	hooks: {
		onChoose: (position: Position) => void
		onClose: () => void
	},
): HTMLElement {
	const items = POSITIONS.map((position) =>
		element(
			'button',
			{
				attributes: {
					'aria-checked': String(position === current),
					role: 'menuitemradio',
					tabindex: '-1',
					type: 'button',
				},
				on: {
					click: () => hooks.onChoose(position),
				},
			},
			positionIcon(position),
			LABELS[position],
		),
	)

	return element(
		'div',
		{
			attributes: {
				'aria-label': 'Position of the bar',
				role: 'menu',
			},
			class: 'surface menu',
			on: {
				keydown: (event) => {
					const step = STEPS[event.key]
					const index = items.indexOf(event.composedPath()[0] as never)

					if (step) {
						event.preventDefault()
						items.at((index + step) % items.length)?.focus()
					} else if (event.key === 'Escape' || event.key === 'Tab') {
						event.preventDefault()
						hooks.onClose()
					}
				},
			},
		},
		...items,
	)
}
