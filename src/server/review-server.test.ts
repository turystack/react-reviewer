import {
	mkdir,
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

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { openReview } from './review-server.js'

const mark = {
	app: 'shop',
	comment: 'A general rule',
	component_files: {
		Badge: '/badge',
		OrderTable: '/order-table',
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
}

const CASES = '{"version":1,"feature":"Orders","cases":[]}'
const SETTLED_CASES =
	'{\n  "version": 1,\n  "feature": "Orders",\n  "cases": []\n}\n'

let workspace: string
let root: string
let closing: AbortController

beforeEach(async () => {
	workspace = await realpath(await mkdtemp(join(tmpdir(), 'workspace-')))
	root = join(workspace, 'apps', 'shop')
	await mkdir(root, {
		recursive: true,
	})
	closing = new AbortController()
})

afterEach(async () => {
	closing.abort()
	await rm(workspace, {
		force: true,
		recursive: true,
	})
})

const open = (options: Partial<Parameters<typeof openReview>[1]> = {}) =>
	openReview(
		root,
		{
			fileOf: async () => null,
			signal: closing.signal,
			...options,
		},
		workspace,
	)

/** Writes until it is seen: a folder is not followed from the very first moment. */
const seenAfter = (path: string, content: string, onChange: () => void) =>
	vi.waitFor(
		async () => {
			await writeFile(path, content)
			await new Promise((resolve) => {
				setTimeout(resolve, 150)
			})
			expect(onChange).toHaveBeenCalled()
		},
		{
			timeout: 8000,
		},
	)

it('keeps the records at the root of the workspace, whatever the app', async () => {
	await open()

	expect((await readdir(workspace)).sort()).toEqual([
		'.review',
		'apps',
	])
	expect(await readdir(root)).toEqual([])
})

it('saves the file of a component by its path from the workspace', async () => {
	const server = createServer(
		await open({
			fileOf: async (address) =>
				address === '/badge' ? null : join(root, 'src', `${address}.tsx`),
		}),
	)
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
						mark,
						screenshots: {
							crop: null,
							screen: null,
						},
					}),
				)
		})
		expect(JSON.parse(text).mark.component_files).toEqual({
			OrderTable: 'apps/shop/src/order-table.tsx',
		})
	} finally {
		await new Promise((resolve) => {
			server.close(resolve)
		})
	}
})

it('puts back on its lines what was there before the server opened', async () => {
	const directory = join(workspace, '.review', 'cases')
	await mkdir(directory, {
		recursive: true,
	})
	await writeFile(join(directory, 'order.json'), CASES)
	await open()

	await vi.waitFor(async () =>
		expect(await readFile(join(directory, 'order.json'), 'utf8')).toBe(
			SETTLED_CASES,
		),
	)
})

it('tries again with the next change what could not be put on its lines', {
	timeout: 20_000,
}, async () => {
	const directory = join(workspace, '.review', 'cases')
	const file = join(directory, 'order.json')
	const inTheWay = join(directory, 'a.json')
	await mkdir(inTheWay, {
		recursive: true,
	})
	await writeFile(file, CASES)
	const onChange = vi.fn()
	await open({
		onChange,
	})
	await seenAfter(file, CASES, onChange)
	expect(await readFile(file, 'utf8')).toBe(CASES)

	await rm(inTheWay, {
		recursive: true,
	})
	await vi.waitFor(
		async () => expect(await readFile(file, 'utf8')).toBe(SETTLED_CASES),
		{
			timeout: 5000,
		},
	)
})

it('follows a folder of cases outside the one of the records, until it closes', {
	timeout: 20_000,
}, async () => {
	const onChange = vi.fn()
	await open({
		cases: '../../docs/cases',
		onChange,
	})
	const directory = join(workspace, 'docs', 'cases')
	const file = join(directory, 'order.json')
	await seenAfter(file, CASES, onChange)

	// Once it is quiet, what the agent wrote gets each value on its line.
	await vi.waitFor(
		async () => expect(await readFile(file, 'utf8')).toBe(SETTLED_CASES),
		{
			timeout: 5000,
		},
	)

	closing.abort()
	await new Promise((resolve) => {
		setTimeout(resolve, 200)
	})
	onChange.mockClear()
	await writeFile(file, CASES)
	await new Promise((resolve) => {
		setTimeout(resolve, 400)
	})
	expect(onChange).not.toHaveBeenCalled()
})

it('tells the page about a mark, and not about a write halfway', {
	timeout: 20_000,
}, async () => {
	const onChange = vi.fn()
	await open({
		onChange,
	})
	const directory = join(workspace, '.review')
	await seenAfter(join(directory, 'note.json'), '{}', onChange)
	await new Promise((resolve) => {
		setTimeout(resolve, 400)
	})
	onChange.mockClear()

	await writeFile(join(directory, 'note.json.1.tmp'), '{')
	await writeFile(join(directory, 'other.lock'), 'server')
	await new Promise((resolve) => {
		setTimeout(resolve, 400)
	})
	expect(onChange).not.toHaveBeenCalled()
})
