import {
	mkdtemp,
	readdir,
	readFile,
	realpath,
	rm,
	writeFile,
} from 'node:fs/promises'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { build } from 'vite'
import { afterEach, beforeEach, expect, it, type Mock, vi } from 'vitest'

import { reactReviewer } from './index.js'

let root: string

beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), 'shop-')))
})

afterEach(async () => {
	vi.unstubAllEnvs()
	await rm(root, {
		force: true,
		recursive: true,
	})
})

async function run(whileOpen: (send: Mock) => Promise<void> = async () => {}) {
	const plugin = reactReviewer({
		directory: '.review',
		position: 'top-right',
	})
	const send = vi.fn()
	const use = vi.fn()
	let close = () => {}
	plugin.configResolved({
		envDir: root,
		mode: 'development',
		root,
	})
	await plugin.configureServer({
		config: {
			root,
		},
		httpServer: {
			once: (_event, listener) => {
				close = listener
			},
		},
		middlewares: {
			use,
		},
		ws: {
			send,
		},
	})
	const tags = plugin.transformIndexHtml()
	await whileOpen(send)
	close()

	return {
		plugin,
		tags,
		use,
	}
}

it('exists only on the dev server, and puts the bar on the page', async () => {
	const { plugin, tags, use } = await run()

	expect(plugin.apply).toBe('serve')
	expect(tags).toMatchObject([
		{
			attrs: {
				async: true,
				'data-position': 'top-right',
			},
		},
	])
	expect(use).toHaveBeenCalledOnce()
})

it('REACT_REVIEWER=off leaves no script, route or folder', async () => {
	vi.stubEnv('REACT_REVIEWER', 'off')
	const { tags, use } = await run()

	expect(tags).toEqual([])
	expect(use).not.toHaveBeenCalled()
	expect(await readdir(root)).toEqual([])
})

it('REACT_REVIEWER=off in the .env of the app counts too', async () => {
	await writeFile(join(root, '.env'), 'REACT_REVIEWER=off')
	const { tags, use } = await run()

	expect(tags).toEqual([])
	expect(use).not.toHaveBeenCalled()
})

it('tells the page when something is written in the folder', async () => {
	await run((send) =>
		vi.waitFor(
			async () => {
				await writeFile(join(root, '.review', 'note.json'), '{}')
				await new Promise((resolve) => {
					setTimeout(resolve, 150)
				})
				expect(send).toHaveBeenCalledWith('react-reviewer:changed', {})
			},
			{
				timeout: 4000,
			},
		),
	)
})

it('knows the file of a component, in either of the addresses Vite gives it', async () => {
	const { use } = await run()
	const [route, handler] = use.mock.calls[0] ?? []
	expect(route).toBe('/@react-reviewer')
	const server = createServer(handler)
	await new Promise<void>((resolve) => {
		server.listen(0, '127.0.0.1', resolve)
	})
	const { port } = server.address() as AddressInfo

	try {
		const text = await new Promise<string>((resolve, reject) => {
			request(
				{
					headers: {
						'content-type': 'application/json',
						origin: `http://127.0.0.1:${port}`,
					},
					host: '127.0.0.1',
					method: 'POST',
					path: '/marks',
					port,
				},
				(response) => {
					let body = ''
					response.on('data', (chunk) => {
						body += chunk
					})
					response.on('end', () => resolve(body))
				},
			)
				.on('error', reject)
				.end(
					JSON.stringify({
						mark: {
							app: 'shop',
							comment: 'A general rule',
							component_files: {
								Badge: `/@fs${root}/packages/ui/badge.tsx`,
								OrderTable: '/src/order-table.tsx',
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
							url: 'http://shop.localhost/orders',
						},
						screenshots: {
							crop: null,
							screen: null,
						},
					}),
				)
		})
		expect(JSON.parse(text).mark.component_files).toEqual({
			Badge: 'packages/ui/badge.tsx',
			OrderTable: 'src/order-table.tsx',
		})
	} finally {
		await new Promise((resolve) => {
			server.close(resolve)
		})
	}
})

it('leaves no trace in a production build', async () => {
	await writeFile(
		join(root, 'index.html'),
		'<!doctype html><title>Shop</title><script type="module" src="/main.js"></script>',
	)
	await writeFile(join(root, 'main.js'), 'document.title = "Shop"')
	await build({
		configFile: false,
		logLevel: 'silent',
		plugins: [
			reactReviewer(),
		],
		root,
	})

	const files = await readdir(join(root, 'dist'), {
		recursive: true,
	})
	const texts = await Promise.all(
		files
			.filter((file) => /\.(html|js)$/u.test(file))
			.map((file) => readFile(join(root, 'dist', file), 'utf8')),
	)

	expect(texts).toHaveLength(2)
	expect(texts.join('')).not.toContain('reviewer')
	expect(await readdir(root)).not.toContain('.review')
})
