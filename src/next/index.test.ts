import {
	mkdir,
	mkdtemp,
	readdir,
	realpath,
	rm,
	writeFile,
} from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { withReactReviewer } from './index.js'

const DEVELOPMENT = 'phase-development-server'
const HOST = 'shop.localhost:3000'
const NONE = undefined as never

type Config = {
	distDir?: string
	env?: Record<string, string>
	experimental?: Record<string, unknown>
	reactStrictMode?: boolean
	rewrites?: () => Promise<{
		afterFiles?: object[]
		beforeFiles: {
			destination: string
			source: string
		}[]
	}>
}

let root: string

beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), 'shop-')))
	vi.spyOn(process, 'cwd').mockReturnValue(root)
})

afterEach(async () => {
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
	await rm(root, {
		force: true,
		recursive: true,
	})
})

const read = async (
	config: Config | (() => Config) = {},
	phase = DEVELOPMENT,
) => (await withReactReviewer<Config>(config)(phase, NONE)) as Config

/** Where Next sends a request of the bar. */
async function addressOf(config: Config, path: string): Promise<string> {
	const [rewrite] = (await config.rewrites?.())?.beforeFiles ?? []

	return rewrite?.destination.replace(':path*', path) ?? ''
}

/** As Next passes it on: its own `host`, and the page's in another header. */
function ask(
	address: string,
	headers: Record<string, string> = {},
	method = 'GET',
	sent?: string,
): Promise<{
	body: string
	status: number | undefined
}> {
	return new Promise((resolve, reject) => {
		request(
			address,
			{
				headers: {
					'x-forwarded-host': HOST,
					...headers,
				},
				method,
			},
			(response) => {
				let body = ''
				response.on('data', (chunk) => {
					body += chunk
				})
				response.on('end', () =>
					resolve({
						body,
						status: response.statusCode,
					}),
				)
			},
		)
			.on('error', reject)
			.end(sent)
	})
}

it('gives the layout its script, and Next the way to the routes', async () => {
	const config = await read({
		env: {
			OWN: 'kept',
		},
		reactStrictMode: true,
	})

	expect(config).toMatchObject({
		env: {
			OWN: 'kept',
		},
		reactStrictMode: true,
	})
	expect(JSON.parse(config.env?.REACT_REVIEWER_SCRIPT ?? '')).toMatchObject({
		'data-app': basename(root),
		'data-react-reviewer-gate': '',
		src: '/@react-reviewer/client/gate.js',
		type: 'module',
	})
	expect(await ask(await addressOf(config, 'rounds'))).toEqual({
		body: '{"rounds":[]}',
		status: 200,
	})
	expect(await readdir(root)).toContain('.review')
})

it.each([
	'phase-production-build',
	'phase-production-server',
])('leaves the config as it was in %s', async (phase) => {
	const own = {
		reactStrictMode: true,
	}

	expect(await read(own, phase)).toBe(own)
	expect(await read(() => own, phase)).toBe(own)
	expect(await readdir(root)).toEqual([])
})

it('REACT_REVIEWER=off leaves no script, route or folder', async () => {
	vi.stubEnv('REACT_REVIEWER', 'off')
	const own = {}

	expect(await read(own)).toBe(own)
	expect(await readdir(root)).toEqual([])
})

it('has one server, however many times the config is read', async () => {
	const [first, second] = await Promise.all([
		read(),
		read(),
	])

	expect(await addressOf(first, '')).toBe(await addressOf(second, ''))
	expect(await addressOf(await read(), '')).toBe(await addressOf(first, ''))
})

it('keeps the rewrites of the app, in either of the ways to write them', async () => {
	const own = {
		destination: '/new',
		source: '/old',
	}
	const list = await read({
		rewrites: async () =>
			[
				own,
			] as never,
	})
	const groups = await read({
		rewrites: async () => ({
			beforeFiles: [
				own,
			],
		}),
	})

	expect((await list.rewrites?.())?.afterFiles).toEqual([
		own,
	])
	expect((await groups.rewrites?.())?.beforeFiles.at(-1)).toBe(own)
	expect((await groups.rewrites?.())?.beforeFiles).toHaveLength(2)
})

it('answers only what came through the app, open on localhost', async () => {
	const address = await addressOf(await read(), 'rounds')
	const { origin } = new URL(address)
	const statusOf = async (...asked: Parameters<typeof ask>) =>
		(await ask(...asked)).status

	// Found by its port, without the key.
	expect(await statusOf(`${origin}/rounds`)).toBe(404)
	expect(await statusOf(`${origin}/@react-reviewer/rounds`)).toBe(404)
	// The page is under another name, or another page is asking.
	expect(
		await statusOf(address, {
			'x-forwarded-host': 'evil.example',
		}),
	).toBe(403)
	expect(
		await statusOf(address, {
			'sec-fetch-site': 'cross-site',
		}),
	).toBe(403)
	const finish = address.replace('rounds', 'finish')
	expect(await statusOf(finish, {}, 'POST')).toBe(403)
	expect(
		await statusOf(
			finish,
			{
				origin: 'http://evil.example',
			},
			'POST',
		),
	).toBe(403)
	// From the page itself it gets there: only there is no round to close yet.
	expect(
		await statusOf(
			finish,
			{
				origin: `http://${HOST}`,
			},
			'POST',
		),
	).toBe(409)
})

it('reads the file of a component from the map of its chunk', async () => {
	const { sourceFileOf } = await import('./source-file.js')
	const chunks = join(root, 'static', 'chunks')
	const map = (source: string) =>
		JSON.stringify({
			mappings: 'AAAA',
			names: [],
			sources: [
				source,
			],
			version: 3,
		})
	await mkdir(chunks, {
		recursive: true,
	})
	await writeFile(join(chunks, 'a.js.map'), map('file:///shop/src/badge.tsx'))
	await writeFile(
		join(chunks, 'b.js.map'),
		map('file:///shop/node_modules/next/link.js'),
	)
	const fileOf = (chunk: string) =>
		sourceFileOf(root, `/_next/static/chunks/${chunk}`)

	expect(await fileOf('a.js:1:1')).toBe('/shop/src/badge.tsx')
	expect(await fileOf('b.js:1:1')).toBeNull()
	expect(await fileOf('missing.js:1:1')).toBeNull()
	expect(await fileOf('../../../static/chunks/a.js:1:1')).toBeNull()
})

it.each([
	[
		'',
		undefined,
		'.next',
	],
	[
		', in the folder Next was told to build in',
		'build',
		'build',
	],
])(
	'saves the file of a component from the map of either build%s',
	async (_, distDir, folder) => {
		const writeMap = async (build: string, chunk: string, source: string) => {
			const chunks = join(root, build, 'static', 'chunks')
			await mkdir(chunks, {
				recursive: true,
			})
			await writeFile(
				join(chunks, `${chunk}.js.map`),
				JSON.stringify({
					mappings: 'AAAA',
					names: [],
					sources: [
						`file://${root}/src/${source}`,
					],
					version: 3,
				}),
			)
		}
		await writeMap(join(folder, 'dev'), 'a', 'badge.tsx')
		await writeMap(folder, 'b', 'order-table.tsx')
		const address = await addressOf(
			await read({
				distDir,
			}),
			'marks',
		)
		const { body, status } = await ask(
			address,
			{
				'content-type': 'application/json',
				origin: `http://${HOST}`,
			},
			'POST',
			JSON.stringify({
				mark: {
					app: 'shop',
					comment: 'A general rule',
					component_files: {
						Badge: '/_next/static/chunks/a.js:1:1',
						Link: '/_next/static/chunks/c.js:1:1',
						OrderTable: '/_next/static/chunks/b.js:1:1',
					},
					components: [],
					element: null,
					mark: null,
					page_title: 'Orders',
					scope: {
						type: 'general',
					},
					screen: {
						height: 900,
						locale: 'en-US',
						pixel_ratio: 1,
						theme: 'light',
						width: 1440,
					},
					scroll: {
						containers: [],
						window: {
							x: 0,
							y: 0,
						},
					},
					url: `http://${HOST}/orders`,
				},
				screenshots: {
					crop: null,
					screen: null,
				},
			}),
		)

		expect(status).toBe(201)
		expect(JSON.parse(body).mark.component_files).toEqual({
			Badge: 'src/badge.tsx',
			OrderTable: 'src/order-table.tsx',
		})
	},
)
