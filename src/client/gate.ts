import { joinDesign } from './design.js'
import { decide } from './start.js'

/** The app comes first: the bar loads when the browser has nothing better to do. */
function whenIdle(work: () => void) {
	const run = () => (document.body ? work() : whenIdle(work))

	if ('requestIdleCallback' in window) {
		window.requestIdleCallback(run, {
			timeout: 500,
		})
	} else {
		setTimeout(run, 100)
	}
}

const load = () =>
	whenIdle(() => {
		// Through a variable, so the bundler does not try to join the two files.
		const client = './client.js'
		void import(/* @vite-ignore */ client)
	})

const decision = decide()

if (decision === 'start') {
	load()
} else if (decision === 'ask') {
	// Loading it again does nothing.
	joinDesign({
		onState: load,
	})
}
