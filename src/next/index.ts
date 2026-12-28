import {
	BASE,
	gateOf,
	isTurnedOff,
	type ReactReviewerOptions,
} from '../server/gate.js'

export type { ReactReviewerOptions }

/** `PHASE_DEVELOPMENT_SERVER`, without asking for Next here. */
const DEVELOPMENT = 'phase-development-server'

type Rewrite = {
	basePath?: false
	destination: string
	source: string
}

type Rewrites = {
	afterFiles?: Rewrite[]
	beforeFiles?: Rewrite[]
	fallback?: Rewrite[]
}

/**
 * Only what the bar reads of Next's config. The rest goes through untouched,
 * whatever the version of Next.
 */
type NextConfig = {
	distDir?: string
	env?: Record<string, string | undefined>
	experimental?: object
	rewrites?: () => Promise<unknown>
}

type ConfigOf<Config> = (
	phase: string,
	context: never,
) => Config | Promise<Config>

/** A list is Next's short way to write `afterFiles`. */
const groupsOf = (rewrites: unknown): Rewrites =>
	Array.isArray(rewrites)
		? {
				afterFiles: rewrites,
			}
		: ((rewrites as Rewrites | undefined) ?? {})

/**
 * The review bar on `next dev`: wraps what `next.config` exports. In any other
 * phase, and with `REACT_REVIEWER=off`, the config comes out as it went in.
 *
 * Next has no place to add a tag to every page, so the root layout draws it:
 * its attributes are in `process.env.REACT_REVIEWER_SCRIPT`, as JSON.
 */
export function withReactReviewer<Config extends object>(
	config: Config | ConfigOf<Config>,
	options: ReactReviewerOptions = {},
): ConfigOf<Config> {
	return async (phase, context) => {
		const own =
			typeof config === 'function'
				? await (config as ConfigOf<Config>)(phase, context)
				: config

		// Next has already read the `.env` files into the environment.
		if (phase !== DEVELOPMENT || isTurnedOff(process.env.REACT_REVIEWER)) {
			return own
		}

		const { BODY_LIMIT, startReviewServer } = await import('./server.js')
		const root = process.cwd()
		const { distDir, env, experimental, rewrites } = own as NextConfig
		const address = await startReviewServer(root, {
			...options,
			distDir,
		})

		return {
			...own,
			env: {
				...env,
				REACT_REVIEWER_SCRIPT: JSON.stringify({
					...gateOf(root, options),
					// No channel here says that the folder changed: see `api.ts`.
					'data-changes': 'focus',
					fetchPriority: 'low',
				}),
			},
			experimental: {
				// With a `proxy.ts`, Next cuts a request in 10 MB: half a screenshot.
				proxyClientMaxBodySize: BODY_LIMIT,
				...experimental,
			},
			rewrites: async () => {
				const groups = groupsOf(await rewrites?.())

				return {
					...groups,
					beforeFiles: [
						{
							// The bar asks for its address from the root, under any `basePath`.
							basePath: false,
							destination: `${address}/:path*`,
							source: `${BASE}/:path*`,
						},
						...(groups.beforeFiles ?? []),
					],
				}
			},
		}
	}
}
