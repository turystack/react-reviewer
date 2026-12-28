export const PARAMETER = 'reviewer'

const SETTING = 'react-reviewer:enabled'

type Environment = {
	automated: boolean
	embedded: boolean
	/** The address the page opened with, before the app's router touched it. */
	openedUrl: string
	preference: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>
	tab: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>
}

function browserEnvironment(): Environment {
	const [navigation] = performance.getEntriesByType('navigation')

	return {
		automated: navigator.webdriver === true,
		embedded: window.top !== window.self,
		openedUrl: navigation?.name || window.location.href,
		preference: window.localStorage,
		tab: window.sessionStorage,
	}
}

/** `ask` is for a frame: it starts only if the page around it allows it. */
export type Decision = 'ask' | 'start' | 'stay'

/**
 * The bar stays away from frames and automated browsers, unless the page opens
 * with `?reviewer=on`, which holds for the tab. `?reviewer=off` turns it off in
 * this browser until someone opens with `on` again.
 */
export function decide(environment?: Environment): Decision {
	try {
		const { automated, embedded, openedUrl, preference, tab } =
			environment ?? browserEnvironment()
		const asked = new URL(openedUrl).searchParams.get(PARAMETER)

		if (asked === 'off') {
			preference.setItem(SETTING, 'off')
			tab.removeItem(SETTING)

			return 'stay'
		}

		if (asked === 'on') {
			preference.removeItem(SETTING)
			tab.setItem(SETTING, 'on')

			return 'start'
		}

		if (preference.getItem(SETTING) === 'off') {
			return 'stay'
		}

		if (tab.getItem(SETTING) === 'on') {
			return 'start'
		}

		return embedded ? 'ask' : automated ? 'stay' : 'start'
	} catch {
		return 'stay'
	}
}
