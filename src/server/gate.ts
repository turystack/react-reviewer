import { basename } from 'node:path'

import type { Position } from '../positions.js'

export const BASE = '/@react-reviewer'
const OFF = new Set([
	'0',
	'false',
	'no',
	'off',
])

export type ReactReviewerOptions = {
	/** Name of the app in the records. Default: the name of the app's folder. */
	app?: string
	/** Folder of the cases, a file per feature. Default: `cases` in the folder of the records. */
	cases?: string
	/** Folder of the records. Default: `.review` at the workspace root. */
	directory?: string
	/** Where the bar starts, until someone moves it. Default: `bottom`. */
	position?: Position
}

/** `REACT_REVIEWER`, however it reached the server. */
export const isTurnedOff = (flag: string | undefined) =>
	OFF.has((flag ?? '').trim().toLowerCase())

/** The tag that brings the bar to a page. */
export const gateOf = (
	root: string,
	{ app, position }: ReactReviewerOptions,
) => ({
	async: true,
	'data-app': app ?? basename(root),
	'data-position': position ?? 'bottom',
	'data-react-reviewer-gate': '',
	src: `${BASE}/client/gate.js`,
	type: 'module',
})
