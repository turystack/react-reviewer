import { expect, it } from 'vitest'

import { STYLES } from './styles.js'

const namesIn = (css: string) => [
	...new Set(
		[
			...css.matchAll(/^\s*(--[a-z-]+):/gmu),
		].map(([, name]) => name),
	),
]
const blockOf = (selector: string) => {
	const start = STYLES.indexOf(`${selector} {`)

	return start < 0 ? '' : STYLES.slice(start, STYLES.indexOf('}', start))
}
const light = namesIn(blockOf(':host'))

it('has a value for every variable it uses: a missing one leaves no color, and no error', () => {
	const used = new Set(
		[
			...STYLES.matchAll(/var\((--[a-z-]+)/gu),
		].map(([, name]) => name),
	)

	expect(light).toContain('--ink')
	expect(
		[
			...used,
		].filter((name) => !light.includes(name)),
	).toEqual([])
})

it('has a value of its own in the dark for each one of the light', () => {
	expect(namesIn(blockOf(':host([data-theme="dark"])')).sort()).toEqual(
		[
			...light,
		].sort(),
	)
})

it('closes every block it opens', () => {
	expect(STYLES.split('{')).toHaveLength(STYLES.split('}').length)
})

it('stands still for whoever asked for less motion', () => {
	expect(
		STYLES.slice(STYLES.indexOf('prefers-reduced-motion: reduce')),
	).toMatch(/animation: none !important; transition: none !important/u)
})
