import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
	type CaseStore,
	createCaseStore,
	matchesPath,
	waitingOn,
} from './case-store.js'

import { CaseFileSchema } from '../case-schema.js'

const FILE = 'order.json'
const DAY = new Date(2026, 11, 22, 14)

const paid = {
	given: 'The order is paid',
	group: 'Refund',
	id: 'refund-paid',
	kind: 'decision',
	path: '/orders/:id',
	then: 'It can be refunded',
}
const loading = {
	...paid,
	id: 'refund-loading',
	kind: 'default',
}
const seen = {
	given: paid.given,
	then: paid.then,
}

let directory: string
let store: CaseStore

const write = (cases: unknown[], head: object = {}) =>
	writeFile(
		join(directory, FILE),
		JSON.stringify(
			{
				feature: 'Orders',
				version: 1,
				...head,
				cases,
			},
			null,
			'\t',
		),
	)
const readText = () => readFile(join(directory, FILE), 'utf8')
const readRaw = async () => JSON.parse(await readText())

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), 'cases-'))
	store = createCaseStore(directory, {
		now: () => DAY,
		person: async () => 'Ana Lopes',
	})
})

afterEach(async () => {
	await rm(directory, {
		force: true,
		recursive: true,
	})
})

describe('answering', () => {
	it('writes the answer in its case, each value on its line, and changes no other', async () => {
		await write([
			{
				...paid,
				covers: [
					'ORD-1',
				],
				note: 'mine',
			},
			loading,
		])
		await store.answer(FILE, paid.id, {
			...seen,
			answer: 'right',
		})

		const raw = await readRaw()
		expect(raw.cases[0]).toMatchObject({
			answered_at: DAY.toISOString(),
			covers: [
				'ORD-1',
			],
			last_answer: {
				...seen,
				answered_by: 'Ana Lopes',
				status: 'right',
			},
			note: 'mine',
			status: 'right',
		})
		expect(raw.cases[1]).toEqual(loading)
		expect(await readText()).toContain(
			'      "covers": [\n        "ORD-1"\n      ],\n      "status": "right",\n',
		)
		expect(CaseFileSchema.safeParse(raw).success).toBe(true)
	})

	it('can change, and keeps what was said to be wrong', async () => {
		await write([
			paid,
		])
		await store.answer(FILE, paid.id, {
			...seen,
			answer: 'wrong',
			comment: 'Only for 90 days',
		})
		await store.answer(FILE, paid.id, {
			...seen,
			answer: 'right',
		})

		expect((await readRaw()).cases[0]).toMatchObject({
			messages: [
				{
					author: 'person',
					created_by: 'Ana Lopes',
					text: 'Only for 90 days',
				},
			],
			status: 'right',
		})
	})

	it('is refused when the text is no longer the one on the screen', async () => {
		await write([
			{
				...paid,
				then: 'It can be refunded for 90 days',
			},
		])

		await expect(
			store.answer(FILE, paid.id, {
				...seen,
				answer: 'right',
			}),
		).rejects.toThrow(/changed while you read it/u)
		expect((await readRaw()).cases[0].status).toBeUndefined()
	})

	it('is not asked for a rule every screen follows', async () => {
		await write([
			loading,
		])

		await expect(
			store.answer(FILE, loading.id, {
				...seen,
				answer: 'right',
			}),
		).rejects.toThrow(/takes no answer/u)
	})

	it('loses none with three servers writing at once', async () => {
		const ids = Array.from(
			{
				length: 12,
			},
			(_, index) => `case-${index}`,
		)
		await write(
			ids.map((id) => ({
				...paid,
				id,
			})),
		)
		const servers = [
			1,
			2,
			3,
		].map(() => createCaseStore(directory))
		await Promise.all(
			ids.map((id, index) =>
				servers[index % 3]?.answer(FILE, id, {
					...seen,
					answer: 'right',
				}),
			),
		)

		expect(
			(await readRaw()).cases.map(({ status }: { status: string }) => status),
		).toEqual(ids.map(() => 'right'))
		expect(await readdir(directory)).toEqual([
			FILE,
		])
	})
})

describe('a case that cannot be answered', () => {
	const right = {
		...seen,
		answer: 'right',
	} as const

	it('was deleted while someone read it', async () => {
		await write([
			loading,
		])

		await expect(store.answer(FILE, paid.id, right)).rejects.toMatchObject({
			message: 'This case was deleted.',
			status: 404,
		})
	})

	it('has an error in its record, and stays as it is', async () => {
		const broken = {
			...paid,
			kind: 'maybe',
		}
		await write([
			broken,
		])

		await expect(store.answer(FILE, paid.id, right)).rejects.toMatchObject({
			message: 'The record of refund-paid has an error.',
			status: 409,
		})
		expect((await readRaw()).cases).toEqual([
			broken,
		])
	})

	it('is in a file that is gone', async () => {
		await expect(store.answer(FILE, paid.id, right)).rejects.toMatchObject({
			message: 'This file of cases no longer exists.',
			status: 404,
		})
	})
})

describe('a text that changes after the answer', () => {
	it.each([
		'given',
		'then',
	])(
		'asks again when it is the %s, and keeps the text that was answered',
		async (field) => {
			await write([
				paid,
			])
			await store.answer(FILE, paid.id, {
				...seen,
				answer: 'right',
			})
			const raw = await readRaw()
			raw.cases[0][field] = 'Something else'
			await writeFile(join(directory, FILE), JSON.stringify(raw))

			// Whoever reads the file by the schema sees it at once.
			expect(CaseFileSchema.parse(raw).cases[0]?.status).toBe('pending')

			const [file] = await store.read()
			expect(file?.cases[0]).toMatchObject({
				answered_at: null,
				last_answer: {
					...seen,
					status: 'right',
				},
				status: 'pending',
			})
			expect((await readRaw()).cases[0]).toMatchObject({
				answered_at: null,
				last_answer: seen,
				status: 'pending',
			})
		},
	)

	it('reading writes nothing while the answers hold', async () => {
		await write([
			paid,
		])
		await store.answer(FILE, paid.id, {
			...seen,
			answer: 'right',
		})
		const text = await readText()
		await createCaseStore(directory).read()

		expect(await readText()).toBe(text)
	})
})

describe('a missing case', () => {
	it('goes to the agent with the words of the person, and comes back to be answered', async () => {
		await write([
			loading,
		])
		const added = await store.add(FILE, {
			path: '/orders/8',
			text: 'A refund in parts',
		})
		await store.add(FILE, {
			path: '/orders/8',
			text: 'A refund twice',
		})

		expect(added).toMatchObject({
			author: 'person',
			given: 'A refund in parts',
			id: 'missing-1',
			path: '/orders/:id',
			status: 'wrong',
			then: '',
		})
		const raw = await readRaw()
		expect(raw.cases.map(({ id }: { id: string }) => id)).toEqual([
			loading.id,
			'missing-1',
			'missing-2',
		])

		raw.cases[1].given = 'Part of the order is refunded'
		raw.cases[1].then = 'The rest can still be refunded'
		await writeFile(join(directory, FILE), JSON.stringify(raw))
		const [file] = await store.read()
		expect(file?.cases[1]).toMatchObject({
			last_answer: {
				given: 'A refund in parts',
			},
			status: 'pending',
		})
	})

	it.each([
		[
			'the one of the first case, on a screen no case is of',
			[
				paid,
			],
			'/orders/:id',
		],
		[
			'the one asked, in a file without a case that can be read',
			[
				{
					...paid,
					kind: 'maybe',
				},
			],
			'/customers/3',
		],
	])('has as its path %s', async (_, cases, path) => {
		await write(cases)

		expect(
			await store.add(FILE, {
				path: '/customers/3',
				text: 'A refund in parts',
			}),
		).toMatchObject({
			path,
		})
		expect((await readRaw()).cases).toHaveLength(2)
	})

	it('can be deleted until the agent writes it', async () => {
		await write([
			paid,
		])
		const { id } = await store.add(FILE, {
			path: '/orders/8',
			text: 'A refund in parts',
		})

		await store.remove(FILE, id)
		await expect(store.remove(FILE, paid.id)).rejects.toThrow(
			/Only a case you added/u,
		)
		expect((await readRaw()).cases).toHaveLength(1)
	})
})

describe('settling', () => {
	it('puts each value on its line, once, and changes nothing in it', async () => {
		await write([
			paid,
		])
		await writeFile(join(directory, 'broken.json'), '{ "cases": [')
		const before = await readRaw()
		await store.settle()

		const text = await readText()
		expect(text.split('\n').slice(0, 6)).toEqual([
			'{',
			'  "version": 1,',
			'  "feature": "Orders",',
			'  "cases": [',
			'    {',
			'      "id": "refund-paid",',
		])
		expect(await readRaw()).toEqual(before)
		await store.settle()
		expect(await readText()).toBe(text)
		expect(await readFile(join(directory, 'broken.json'), 'utf8')).toBe(
			'{ "cases": [',
		)
	})
})

describe('reading', () => {
	it('there are no cases before the folder exists', async () => {
		expect(await createCaseStore(join(directory, 'gone')).read()).toEqual([])
	})

	it('a file without a list of cases says so, and is not written over', async () => {
		const text = '{"feature":"Orders","version":1}'
		await writeFile(join(directory, FILE), text)
		await store.settle()

		expect(await store.read()).toMatchObject([
			{
				cases: [],
				feature: 'order',
				problems: [
					'order.json has no list of cases.',
				],
			},
		])
		expect(await readText()).toBe(text)
	})

	it('without a good head, takes the name of the file and shows the cases', async () => {
		const { id: _, ...nameless } = paid
		await write(
			[
				nameless,
				loading,
			],
			{
				version: 2,
			},
		)

		expect(await store.read()).toMatchObject([
			{
				app: null,
				cases: [
					{
						id: loading.id,
					},
				],
				feature: 'order',
				problems: [
					expect.stringContaining(
						'order.json: could not read the head. version: ',
					),
					expect.stringContaining('order.json: could not read case 1. id: '),
				],
			},
		])
	})

	it('does not check again a file that did not change', async () => {
		await write([
			paid,
		])
		const [before] = await store.read()
		const [same] = await store.read()
		await write([
			loading,
		])
		const [after] = await store.read()

		expect(same).toBe(before)
		expect(after?.cases.map(({ id }) => id)).toEqual([
			loading.id,
		])
	})

	it('counts what waits on a screen: its app, its decisions, not answered', async () => {
		await write(
			[
				paid,
				loading,
				{
					...paid,
					id: 'list',
					path: '/orders',
				},
			],
			{
				app: 'shop',
			},
		)
		const files = await store.read()

		expect(waitingOn(files, 'shop', '/orders/8')).toBe(1)
		expect(waitingOn(files, 'admin', '/orders/8')).toBe(0)
		expect(waitingOn([], 'shop', '/orders/8')).toBeNull()
	})

	it.each([
		[
			'/orders',
			'/orders',
			true,
		],
		[
			'/orders?tab=open',
			'/orders/',
			true,
		],
		[
			'/orders/:id',
			'/orders/8',
			true,
		],
		[
			'/orders/:id',
			'/orders',
			false,
		],
		[
			'/orders/:id',
			'/orders/8/items',
			false,
		],
		[
			'/',
			'/',
			true,
		],
	])('%s and %s: %s', (pattern, path, expected) => {
		expect(matchesPath(pattern, path)).toBe(expected)
	})

	it('names what is wrong in a file, and shows the good cases', async () => {
		await write([
			paid,
			{
				...paid,
				id: 'no-kind',
				kind: 'maybe',
			},
			paid,
			{
				...paid,
				id: 'nowhere',
				open: 'javascript:alert(1)',
			},
			{
				...paid,
				id: 'silent',
				then: '',
			},
		])
		await writeFile(join(directory, 'broken.json'), '{ "cases": [')
		await writeFile(join(directory, 'notes.txt'), 'not a file of cases')
		const [broken, orders, ...others] = await store.read()

		expect(others).toEqual([])
		expect(broken?.problems).toEqual([
			expect.stringContaining('broken.json is not valid JSON'),
		])
		expect(orders?.cases).toHaveLength(1)
		expect(orders?.problems).toEqual([
			expect.stringContaining('order.json: could not read no-kind. kind'),
			expect.stringContaining('“refund-paid” is used more than once'),
			expect.stringContaining('nowhere. open'),
			expect.stringContaining('silent. then'),
		])
	})

	it('names a file in conflict, and does not write over it', async () => {
		const text =
			'{\n<<<<<<< HEAD\n  "version": 1,\n=======\n  "version": 2,\n>>>>>>> bruno\n  "cases": []\n}\n'
		await writeFile(join(directory, FILE), text)

		await expect(store.read()).resolves.toMatchObject([
			{
				cases: [],
				conflict: true,
				problems: [
					expect.stringContaining('order.json has a merge conflict'),
				],
			},
		])
		await expect(store.remove(FILE, paid.id)).rejects.toThrow(/conflict/u)
		expect(await readText()).toBe(text)
	})

	it('does not write over a broken file', async () => {
		await writeFile(join(directory, FILE), '{ "cases": [')

		await expect(
			store.add(FILE, {
				path: '/orders',
				text: 'One more',
			}),
		).rejects.toThrow(/not valid JSON/u)
		expect(await readText()).toBe('{ "cases": [')
	})

	it.each([
		'../order.json',
		'order',
		'.lock',
	])('refuses a file outside the folder: %s', async (file) => {
		await expect(store.remove(file, paid.id)).rejects.toThrow('Invalid file.')
	})
})
