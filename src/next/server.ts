import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'

import { sourceFileOf } from './source-file.js'

import type { ReactReviewerOptions } from '../server/gate.js'
import { openReview } from '../server/review-server.js'
import { workspaceRootOf } from '../server/workspace.js'

export { BODY_LIMIT } from '../server/routes.js'

const RUNNING = Symbol.for('@turystack/react-reviewer/next')

type Building = {
	/** Where Next puts what it builds, as in its config. */
	distDir?: string
}

type Process = typeof globalThis & {
	[RUNNING]?: Map<string, Promise<string>>
}

/**
 * The bar's routes on a server of their own, reached only through the app: it
 * listens on this computer alone, and answers nothing without the key that Next
 * puts in the address. That is what makes the host Next passes on worth
 * trusting: a page that finds the port cannot say it is another one.
 */
async function listen(
	root: string,
	options: ReactReviewerOptions & Building,
): Promise<string> {
	const build = resolve(root, options.distDir ?? '.next')
	const key = randomBytes(24).toString('hex')
	const routes = await openReview(
		root,
		{
			...options,
			// Next 16 has a folder for development in the one of the build.
			fileOf: async (address) =>
				(await sourceFileOf(join(build, 'dev'), address)) ??
				sourceFileOf(build, address),
		},
		workspaceRootOf(root),
	)
	const server = createServer((request, response) => {
		if (!request.url?.startsWith(`/${key}/`)) {
			response.statusCode = 404
			response.end()

			return
		}

		const host = request.headers['x-forwarded-host']
		request.url = request.url.slice(key.length + 1)
		request.headers.host = Array.isArray(host) ? host[0] : host
		void routes(request, response)
	})

	await new Promise<void>((resolve, reject) => {
		server.once('error', reject)
		server.listen(0, '127.0.0.1', resolve)
	})
	// It lives as long as the dev server, and never holds it open.
	server.unref()

	return `http://127.0.0.1:${(server.address() as AddressInfo).port}/${key}`
}

/** One server per app, however many times Next reads its config. */
export function startReviewServer(
	root: string,
	options: ReactReviewerOptions & Building,
): Promise<string> {
	const scope = globalThis as Process
	scope[RUNNING] ??= new Map()
	const address = scope[RUNNING].get(root) ?? listen(root, options)
	scope[RUNNING].set(root, address)

	return address
}
