// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api, onDiskChange, screenshotUrl } from './api.js'

import type { NewMark } from '../schema.js'

const fetched = vi.fn<typeof fetch>()

const answerWith = (body: string, status = 200) =>
	fetched.mockResolvedValueOnce(
		new Response(body, {
			status,
		}),
	)

beforeEach(() => {
	vi.stubGlobal('fetch', fetched)
})

afterEach(() => {
	document.body.innerHTML = ''
	fetched.mockReset()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

const change = {
	answer: 'right' as const,
	given: 'Paid',
	then: 'It ships',
}
const mark = {
	app: 'shop',
} as NewMark
const screenshots = {
	crop: null,
	screen: 'data:image/webp;base64,AA',
}

describe('requests', () => {
	it.each([
		[
			'reads the page of an app',
			() => api.page('shop', '/orders/a b'),
			'page?app=shop&path=%2Forders%2Fa+b',
			'GET',
			undefined,
		],
		[
			'reads the cases of a screen',
			() => api.cases('shop', '/orders'),
			'cases?app=shop&path=%2Forders',
			'GET',
			undefined,
		],
		[
			'reads the rounds',
			() => api.rounds(),
			'rounds',
			'GET',
			undefined,
		],
		[
			'adds a case, with the file name escaped',
			() =>
				api.addCase('order list.json', {
					path: '/orders',
					text: 'Empty list',
				}),
			'cases/order%20list.json',
			'POST',
			{
				path: '/orders',
				text: 'Empty list',
			},
		],
		[
			'answers a case',
			() => api.answerCase('order.json', 'paid', change),
			'cases/order.json/paid',
			'PATCH',
			change,
		],
		[
			'deletes a case',
			() => api.removeCase('order.json', 'paid'),
			'cases/order.json/paid',
			'DELETE',
			{},
		],
		[
			'creates a mark with its screenshots',
			() => api.create(mark, screenshots),
			'marks',
			'POST',
			{
				mark,
				screenshots,
			},
		],
		[
			'changes a mark',
			() =>
				api.change('round-1', '007', {
					action: 'approve',
				}),
			'marks/round-1/007',
			'PATCH',
			{
				action: 'approve',
			},
		],
		[
			'deletes a mark',
			() => api.remove('round-1', '007'),
			'marks/round-1/007',
			'DELETE',
			{},
		],
		[
			'closes the round',
			() => api.finish(),
			'finish',
			'POST',
			{},
		],
	])('%s', async (_, call, path, method, body) => {
		answerWith('{"answered":true}')

		await expect(call()).resolves.toEqual({
			answered: true,
		})
		const [url, options] = fetched.mock.calls[0] ?? []
		expect(url).toBe(`/@react-reviewer/${path}`)
		expect(options?.method).toBe(method)
		expect(options?.body).toBe(
			body === undefined ? undefined : JSON.stringify(body),
		)
		expect(options?.headers).toEqual(
			body === undefined
				? undefined
				: {
						'Content-Type': 'application/json',
					},
		)
	})

	it('says what the server said when it refuses', async () => {
		answerWith('{"message":"This mark was deleted."}', 404)

		await expect(api.rounds()).rejects.toThrow('This mark was deleted.')
	})

	it('says the status when the refusal has no words', async () => {
		answerWith('<html>', 502)

		await expect(api.rounds()).rejects.toThrow(
			'The server refused the request (502).',
		)
	})

	it('says the dev server is out when nothing answers', async () => {
		fetched.mockRejectedValueOnce(new TypeError('Failed to fetch'))

		await expect(api.rounds()).rejects.toThrow(
			'The dev server did not answer. Try again.',
		)
	})
})

it('a screenshot is served from the folder of its round', () => {
	expect(screenshotUrl('round-1', '007-screen.webp')).toBe(
		'/@react-reviewer/files/round-1/007-screen.webp',
	)
})

describe('changes on disk', () => {
	/** Vitest puts a client of its own in the place of Vite's. */
	async function connection() {
		const path = '/@vite/client'
		const client = (await import(/* @vite-ignore */ path)) as {
			createHotContext: (owner: string) => {
				on: (event: string, listener: () => void) => void
			}
		}

		return vi.spyOn(client, 'createHotContext')
	}

	it('come through the connection of Vite', async () => {
		const on = vi.fn()
		const createHotContext = (await connection()).mockReturnValue({
			on,
		})
		const listener = vi.fn()
		await onDiskChange(listener)

		expect(createHotContext).toHaveBeenCalledWith(
			'/@react-reviewer/client/client.js',
		)
		expect(on).toHaveBeenCalledWith('react-reviewer:changed', listener)
	})

	it('are left to the gate when it says it tells them', async () => {
		const createHotContext = await connection()
		document.body.innerHTML =
			'<script data-react-reviewer-gate data-changes></script>'
		await onDiskChange(vi.fn())

		expect(createHotContext).not.toHaveBeenCalled()
	})

	it('are not told without the connection, and nothing fails', async () => {
		const createHotContext = (await connection()).mockImplementation(() => {
			throw new Error('No connection')
		})

		await expect(onDiskChange(vi.fn())).resolves.toBeUndefined()
		expect(createHotContext).toHaveBeenCalledOnce()
	})
})
