export const POSITIONS = [
	'top-left',
	'top-right',
	'bottom-left',
	'bottom',
	'bottom-right',
] as const

/** Where the bar sits on the screen. */
export type Position = (typeof POSITIONS)[number]
