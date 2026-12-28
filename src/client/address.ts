import { PARAMETER } from './start.js'

/** The page's address, without the parameter that turns the bar on. */
export function pageUrl(href = window.location.href): string {
	const url = new URL(href)
	url.searchParams.delete(PARAMETER)

	return url.href
}
