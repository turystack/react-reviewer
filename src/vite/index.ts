import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'

import { loadEnv } from 'vite'

import {
	BASE,
	gateOf,
	isTurnedOff,
	type ReactReviewerOptions,
} from '../server/gate.js'
import { openReview } from '../server/review-server.js'
import { workspaceRootOf } from '../server/workspace.js'

export type { ReactReviewerOptions }

/**
 * Only what the bar uses of the server. The app and this package may have
 * different copies of Vite, and the full types of one do not match the other's.
 */
type DevServer = {
	config: {
		root: string
	}
	httpServer: {
		once: (event: 'close', listener: () => void) => unknown
	} | null
	middlewares: {
		use: (
			route: string,
			handler: (request: IncomingMessage, response: ServerResponse) => void,
		) => unknown
	}
	ws: {
		send: (event: string, payload?: unknown) => void
	}
}

type ReviewerPlugin = {
	apply: 'serve'
	configResolved: (config: {
		envDir: string | false
		mode: string
		root: string
	}) => void
	configureServer: (server: DevServer) => Promise<void>
	name: string
	transformIndexHtml: () => {
		attrs: Record<string, string | boolean>
		injectTo: 'head'
		tag: string
	}[]
}

/**
 * The review bar on the dev server. `REACT_REVIEWER=off` in the environment or
 * in the app's `.env` removes it entirely: no script, no route.
 */
export function reactReviewer(
	options: ReactReviewerOptions = {},
): ReviewerPlugin {
	let enabled = false
	let root = ''

	return {
		apply: 'serve',
		configResolved(config) {
			enabled = !isTurnedOff(
				process.env.REACT_REVIEWER ??
					loadEnv(config.mode, config.envDir || config.root, 'REACT_REVIEWER')
						.REACT_REVIEWER,
			)
			root = config.root
		},
		async configureServer(server) {
			if (!enabled) {
				return
			}

			const closing = new AbortController()
			const routes = await openReview(
				root,
				{
					...options,
					// Vite serves under `/@fs` what is outside the app's folder.
					fileOf: async (address) =>
						address.startsWith('/@fs/')
							? address.slice('/@fs'.length)
							: join(root, address),
					onChange: () => server.ws.send('react-reviewer:changed', {}),
					signal: closing.signal,
				},
				workspaceRootOf(root),
			)
			server.middlewares.use(BASE, (request, response) => {
				void routes(request, response)
			})
			server.httpServer?.once('close', () => closing.abort())
		},
		name: 'react-reviewer',
		transformIndexHtml() {
			return enabled
				? [
						{
							attrs: {
								...gateOf(root, options),
								fetchpriority: 'low',
							},
							injectTo: 'head',
							tag: 'script',
						},
					]
				: []
		},
	}
}
