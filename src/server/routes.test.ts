import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createCaseStore } from './case-store.js'
import { createReviewRoutes } from './routes.js'
import { createReviewStore } from './store.js'

const PNG = `data:image/png;base64,${Buffer.from([
	0x89,
	0x50,
	0x4e,
	0x47,
	0x0d,
	0x0a,
	0x1a,
	0x0a,
]).toString('base64')}`
const HOST = 'shop.localhost:5173'
const ORIGIN = `http://${HOST}`

const mark = {
	app: 'shop',
	comment: 'A general rule',
	component_files: {},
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
	url: `${ORIGIN}/orders`,
}

let directory: string
let server: Server

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), 'review-'))
	server = createServer(
		createReviewRoutes({
			cases: createCaseStore(join(directory, 'cases')),
			clientFile: async (name) =>
				name === 'gate.js' ? Buffer.from('gate') : null,
			sourceFile: async (address) =>
				address.startsWith('/src/') ? `apps/shop${address}` : null,
			store: createReviewStore(directory),
		}),
	)
	await new Promise<void>((resolve) => {
		server.listen(0, '127.0.0.1', resolve)
	})
})

afterEach(async () => {
	await new Promise((resolve) => {
		server.close(resolve)
	})
	await rm(directory, {
		force: true,
		recursive: true,
	})
})

type Call = {
	body?: string
	headers?: Record<string, string>
	method?: string
	path?: string
}

/** Node's `fetch` does not let one choose Host or Origin. */
function call({
	body = JSON.stringify({
		mark,
		screenshots: {
			crop: null,
			screen: PNG,
		},
	}),
	headers = {},
	method = 'POST',
	path = '/marks',
}: Call): Promise<{
	body: string
	status: number
}> {
	return new Promise((resolve, reject) => {
		const request = httpRequest(
			{
				headers: {
					'content-type': 'application/json',
					host: HOST,
					origin: ORIGIN,
					...headers,
				},
				host: '127.0.0.1',
				method,
				path,
				port: (server.address() as AddressInfo).port,
			},
			(response) => {
				const chunks: Buffer[] = []
				response.on('data', (chunk) => chunks.push(chunk))
				response.on('end', () =>
					resolve({
						body: Buffer.concat(chunks).toString('utf8'),
						status: response.statusCode ?? 0,
					}),
				)
			},
		)
		request.on('error', reject)
		request.end(method === 'GET' ? undefined : body)
	})
}

describe('origin', () => {
	it('accepts the page itself', async () => {
		expect((await call({})).status).toBe(201)
	})

	it.each([
		[
			'an outside site',
			{
				origin: 'https://example.com',
			},
		],
		[
			'another localhost',
			{
				origin: 'http://other.localhost:5173',
			},
		],
		[
			'an opaque origin',
			{
				origin: 'null',
			},
		],
		[
			'an outside name that resolves here',
			{
				host: 'example.com',
				origin: 'http://example.com',
			},
		],
		[
			'a name that looks like localhost',
			{
				host: 'localhost.example.com',
				origin: 'http://localhost.example.com',
			},
		],
		[
			'a host that is not an address',
			{
				host: '[shop',
			},
		],
		[
			'an origin that is not an address',
			{
				origin: 'shop',
			},
		],
		[
			'a request flagged as cross-site',
			{
				'sec-fetch-site': 'cross-site',
			},
		],
	])('refuses %s', async (_, headers) => {
		expect(
			(
				await call({
					headers,
				})
			).status,
		).toBe(403)
		expect(await readdir(directory)).toEqual([])
	})

	it('refuses a write without an origin', async () => {
		const { status } = await call({
			headers: {
				origin: '',
			},
		})

		expect(status).toBe(403)
	})
})

it('saves the path of each component file from the workspace root, when there is one', async () => {
	const { body } = await call({
		body: JSON.stringify({
			mark: {
				...mark,
				component_files: {
					Badge: '/@id/badge',
					OrderTable: '/src/order-table.tsx',
				},
			},
			screenshots: {
				crop: null,
				screen: null,
			},
		}),
	})

	expect(JSON.parse(body).mark.component_files).toEqual({
		OrderTable: 'apps/shop/src/order-table.tsx',
	})
})

describe('body', () => {
	it.each([
		[
			'a type that is not JSON',
			415,
			{
				headers: {
					'content-type': 'text/plain',
				},
			},
		],
		[
			'broken JSON',
			400,
			{
				body: '{',
			},
		],
		[
			'a mark without a comment',
			400,
			{
				body: JSON.stringify({
					mark: {
						...mark,
						comment: '  ',
					},
					screenshots: {
						crop: null,
						screen: null,
					},
				}),
			},
		],
		[
			'a screenshot that is not what it says',
			400,
			{
				body: JSON.stringify({
					mark,
					screenshots: {
						crop: null,
						screen: PNG.replace('png', 'webp'),
					},
				}),
			},
		],
		[
			'a body over the limit',
			413,
			{
				body: `"${'a'.repeat(25 * 1024 * 1024)}"`,
			},
		],
	] satisfies [
		string,
		number,
		Call,
	][])('refuses %s', async (_, status, options) => {
		expect((await call(options)).status).toBe(status)
		expect(await readdir(directory)).toEqual([])
	})
})

describe('path', () => {
	it.each([
		'/files/..%2F..%2Fetc/passwd.png',
		'/files/2026-12-22-round-1/..%2F..%2Fsecret.png',
		'/files/2026-12-22-round-1/round.json',
	])('refuses %s', async (path) => {
		expect(
			(
				await call({
					method: 'GET',
					path,
				})
			).status,
		).toBe(400)
	})

	it('takes a WebP, and refuses bytes that are no image, whatever they say', async () => {
		const send = (content: string) =>
			call({
				body: JSON.stringify({
					mark,
					screenshots: {
						crop: null,
						screen: content,
					},
				}),
			})
		const base64 = (text: string) =>
			Buffer.from(text, 'latin1').toString('base64')
		const saved = await send(
			`data:image/webp;base64,${base64('RIFF\x10\x00\x00\x00WEBPVP8 ')}`,
		)

		expect(saved.status).toBe(201)
		expect(JSON.parse(saved.body).mark.screenshots.screen).toMatch(/\.webp$/u)

		for (const content of [
			`data:image/png;base64,${base64('<svg onload="alert(1)">')}`,
			PNG.replace('data:image/png;base64,', ''),
		]) {
			expect(await send(content)).toEqual({
				body: JSON.stringify({
					message: 'The screenshot must be a WebP or a PNG.',
				}),
				status: 400,
			})
		}
	})

	it('says when what is wrong is the body itself', async () => {
		const { body, status } = await call({
			body: '[]',
		})

		expect(status).toBe(400)
		expect(JSON.parse(body).message).toMatch(/^Invalid record at body: ./u)
	})

	it('serves the saved screenshot', async () => {
		const saved = JSON.parse((await call({})).body)
		const { status } = await call({
			method: 'GET',
			path: `/files/${saved.round}/${saved.mark.screenshots.screen}`,
		})

		expect(status).toBe(200)
	})
})

describe('what the bar reads', () => {
	const read = async (path: string) =>
		call({
			method: 'GET',
			path,
		})

	it("the page's state has the counts and only that page's marks", async () => {
		const onPage = {
			...mark,
			mark: {
				area_in_element: null,
				click_in_element: null,
				covers: [],
				in_document: {
					height: 1,
					width: 1,
					x: 0,
					y: 0,
				},
				in_viewport: {
					height: 1,
					width: 1,
					x: 0,
					y: 0,
				},
				mode: 'element',
			},
		}

		for (const entry of [
			mark,
			onPage,
			{
				...onPage,
				url: `${ORIGIN}/customers`,
			},
			{
				...onPage,
				app: 'admin',
			},
		]) {
			await call({
				body: JSON.stringify({
					mark: entry,
					screenshots: {
						crop: null,
						screen: null,
					},
				}),
			})
		}

		const state = JSON.parse((await read('/page?app=shop&path=%2Forders')).body)

		expect(state).toMatchObject({
			can_finish: true,
			check: 0,
			open: 4,
		})
		expect(state.entries).toHaveLength(1)
		expect(Object.keys(state.entries[0].mark).sort()).toEqual([
			'comment',
			'element',
			'id',
			'mark',
			'number',
			'status',
		])
		expect(
			JSON.parse((await read('/rounds')).body).rounds[0].marks,
		).toHaveLength(4)
	})

	it("serves the bar's own files, and nothing else", async () => {
		expect(await read('/client/gate.js')).toEqual({
			body: 'gate',
			status: 200,
		})
		expect((await read('/client/other.js')).status).toBe(404)
	})

	it('the cases of the screen that asks, and takes the answers', async () => {
		const about = {
			given: 'The order is paid',
			then: 'It can be refunded',
		}
		await mkdir(join(directory, 'cases'))
		await writeFile(
			join(directory, 'cases', 'order.json'),
			JSON.stringify({
				cases: [
					{
						...about,
						group: 'Refund',
						id: 'refund-paid',
						kind: 'decision',
						path: '/orders/:id',
					},
				],
				feature: 'Orders',
				version: 1,
			}),
		)
		const waiting = async (path: string) =>
			JSON.parse((await read(`/page?app=shop&path=${path}`)).body).waiting_cases
		const answer = (item: string, change: object) =>
			call({
				body: JSON.stringify(change),
				method: 'PATCH',
				path: `/cases/${item}`,
			})

		expect(await waiting('/orders/8')).toBe(1)
		expect(await waiting('/orders')).toBe(0)
		const { files } = JSON.parse(
			(await read('/cases?app=shop&path=/orders/8')).body,
		)
		expect(files[0].cases[0]).toMatchObject({
			id: 'refund-paid',
			on_screen: true,
			status: 'pending',
		})

		expect(
			(
				await answer('order.json/refund-paid', {
					...about,
					answer: 'wrong',
					comment: '  ',
				})
			).status,
		).toBe(400)
		expect(
			(
				await answer('..%2Forder.json/refund-paid', {
					...about,
					answer: 'right',
				})
			).status,
		).toBe(400)
		expect(await waiting('/orders/8')).toBe(1)
		expect(
			(
				await answer('order.json/refund-paid', {
					...about,
					answer: 'right',
				})
			).status,
		).toBe(200)
		expect(await waiting('/orders/8')).toBe(0)

		const added = await call({
			body: JSON.stringify({
				path: '/orders/8',
				text: 'A refund in parts',
			}),
			path: '/cases/order.json',
		})
		expect(added.status).toBe(201)
		expect(
			(
				await call({
					body: '',
					method: 'DELETE',
					path: `/cases/order.json/${JSON.parse(added.body).id}`,
				})
			).status,
		).toBe(200)
	})
})

describe('the life of a mark', () => {
	const change = (place: string, body: object) =>
		call({
			body: JSON.stringify(body),
			method: 'PATCH',
			path: `/marks/${place}`,
		})

	it('changes it, deletes it, and closes the round', async () => {
		const first = JSON.parse((await call({})).body)
		const second = JSON.parse((await call({})).body)
		const place = `${first.round}/${first.mark.id}`
		const edited = await change(place, {
			action: 'edit',
			comment: 'Another rule',
			scope: mark.scope,
		})

		expect(edited.status).toBe(200)
		expect(JSON.parse(edited.body)).toMatchObject({
			comment: 'Another rule',
			id: first.mark.id,
		})
		// Nobody resolved it yet.
		expect(
			(
				await change(place, {
					action: 'approve',
				})
			).status,
		).toBe(409)
		expect(
			await call({
				body: '',
				method: 'DELETE',
				path: `/marks/${place}`,
			}),
		).toEqual({
			body: '{}',
			status: 200,
		})

		const finished = await call({
			body: '{}',
			path: '/finish',
		})
		expect(finished.status).toBe(200)
		const { rounds } = JSON.parse(
			(
				await call({
					method: 'GET',
					path: '/rounds',
				})
			).body,
		)
		expect(rounds).toMatchObject([
			{
				finished_at: expect.any(String),
				marks: [
					{
						id: second.mark.id,
					},
				],
			},
		])
	})
})

it.each([
	[
		'GET',
		'/',
	],
	[
		'GET',
		'/marks',
	],
	[
		'POST',
		'/rounds',
	],
])('%s %s is no route', async (method, path) => {
	expect(
		await call({
			method,
			path,
		}),
	).toEqual({
		body: '{"message":"Unknown route."}',
		status: 404,
	})
})

it('refuses an address that does not decode', async () => {
	const { body, status } = await call({
		method: 'GET',
		path: '/marks/%E0%A4%A',
	})

	expect(status).toBe(400)
	expect(JSON.parse(body).message).toBe('This address is not valid.')
})

it('says why, when a mark could not be saved', async () => {
	await rm(directory, {
		recursive: true,
	})
	await writeFile(directory, 'a file in the place of the folder')
	const { body, status } = await call({})

	expect(status).toBe(500)
	expect(JSON.parse(body).message).toMatch(/^Could not save: ./u)
})
