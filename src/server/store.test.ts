import {
	cp,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	utimes,
	writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
	createReviewStore,
	type ReviewStore,
	type Screenshot,
} from './store.js'

import { MarkSchema, type NewMark, RoundSchema } from '../schema.js'

const PNG = Buffer.from([
	0x89,
	0x50,
	0x4e,
	0x47,
	0x0d,
	0x0a,
	0x1a,
	0x0a,
])
const NO_PRINTS = {
	crop: null,
	screen: null,
}

function newMark(change: Partial<NewMark> = {}): NewMark {
	return {
		app: 'shop',
		comment: 'This button should be blue',
		component_files: {
			OrderNextStep: '/src/order-next-step.tsx',
		},
		components: [
			'OrderNextStep',
		],
		element: {
			in_repeated_item: true,
			inside_dialog: null,
			name: 'Deliver',
			near: [
				'Grace Hopper',
			],
			near_only_here: [
				'Grace Hopper',
			],
			role: 'button',
			selector: 'main > button',
			tag: 'button',
			text: 'Deliver',
		},
		mark: {
			area_in_element: null,
			click_in_element: {
				x: 4,
				y: 5,
			},
			covers: [],
			in_document: {
				height: 36,
				width: 148,
				x: 10,
				y: 900,
			},
			in_viewport: {
				height: 36,
				width: 148,
				x: 10,
				y: 20,
			},
			mode: 'element',
		},
		page_title: 'Orders',
		scope: {
			type: 'here',
		},
		screen: {
			height: 900,
			locale: 'en-US',
			pixel_ratio: 2,
			theme: 'light',
			width: 1440,
		},
		scroll: {
			containers: [],
			window: {
				x: 0,
				y: 880,
			},
		},
		url: 'http://shop.localhost:5173/orders?situation=ready',
		...change,
	}
}

let directory: string
let store: ReviewStore

const DAY = new Date(2026, 11, 22, 14)
const ROUND = /^2026-12-22-round-1-[a-z0-9]+$/u

const shot = (type: Screenshot['type'] = 'webp'): Screenshot => ({
	content: PNG,
	type,
})

/** The store of one person. In `folder`, their copy of the repository. */
const storeOf = (name: string, folder = directory, at = DAY) =>
	createReviewStore(folder, {
		now: () => at,
		person: async () => name,
	})

type Place = {
	id: string
	round: string
}

const pathOf = ({ id, round }: Place, folder = directory) =>
	join(folder, round, `${id}.json`)

const readJson = async (path: string) =>
	JSON.parse(await readFile(path, 'utf8'))

async function made(
	change: Partial<NewMark> = {},
	by = store,
): Promise<
	Place & {
		number: number
	}
> {
	const { mark, round } = await by.create(newMark(change), NO_PRINTS)

	return {
		id: mark.id,
		number: mark.number,
		round,
	}
}

/** What the agent does: reads the file of the mark, changes it and writes it. */
async function agentWrites(place: Place, change: object, folder = directory) {
	const path = pathOf(place, folder)
	await writeFile(
		path,
		JSON.stringify({
			...(await readJson(path)),
			...change,
		}),
	)
}

const RESOLVED = {
	resolution: {
		note_from_agent: 'extra',
		screens: [
			{
				screenshot: '001-after.png',
			},
		],
		summary: 'Blue button.',
	},
	status: 'resolved',
}

const numbersIn = async (from = store) =>
	(await from.read()).rounds
		.flatMap(({ marks }) => marks)
		.map(({ comment, number }) => `${number} ${comment}`)
		.sort()

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), 'review-'))
	store = storeOf('Ana Lopes')
})

afterEach(async () => {
	await rm(directory, {
		force: true,
		recursive: true,
	})
})

describe('writing', () => {
	it('gives each mark a file of its own, with its screenshots next to it', async () => {
		const { mark, round } = await store.create(newMark(), {
			crop: shot('png'),
			screen: shot(),
		})

		expect(round).toMatch(ROUND)
		expect(mark.id).toMatch(/^20261222-\d{6}-[a-z0-9]+$/u)
		expect((await readdir(join(directory, round))).sort()).toEqual([
			`${mark.id}-crop.png`,
			`${mark.id}-screen.webp`,
			`${mark.id}.json`,
			'round.json',
		])

		const path = pathOf({
			id: mark.id,
			round,
		})
		const raw = await readJson(path)
		expect(MarkSchema.parse(raw)).toEqual(mark)
		expect(raw).toMatchObject({
			created_by: 'Ana Lopes',
			number: 1,
			screenshots: {
				crop: `${mark.id}-crop.png`,
				screen: `${mark.id}-screen.webp`,
			},
		})
		expect(Object.keys(raw).slice(0, 5)).toEqual([
			'id',
			'number',
			'status',
			'scope',
			'comment',
		])
		expect(
			RoundSchema.parse(await readJson(join(directory, round, 'round.json'))),
		).toMatchObject({
			finished_at: null,
			round,
			started_by: 'Ana Lopes',
		})
	})

	it('writes the same text for the same content, whatever the order it came in', async () => {
		const place = await made()
		const path = pathOf(place)
		const text = await readFile(path, 'utf8')
		const reversed = Object.fromEntries(
			Object.entries(JSON.parse(text)).reverse(),
		)
		await writeFile(path, JSON.stringify(reversed))
		await store.change(place.round, place.id, {
			action: 'edit',
			comment: newMark().comment,
			scope: newMark().scope,
		})

		expect(await readFile(path, 'utf8')).toBe(text)
	})

	it('loses no mark with three servers writing at once', async () => {
		const servers = [
			1,
			2,
			3,
		].map(() => storeOf('Ana Lopes'))
		const results = await Promise.all(
			Array.from(
				{
					length: 30,
				},
				(_, index) =>
					servers[index % 3]?.create(
						newMark({
							comment: `mark ${index}`,
						}),
						{
							crop: null,
							screen: shot(),
						},
					),
			),
		)

		expect(new Set(results.map((result) => result?.round)).size).toBe(1)
		const [round] = (await store.read()).rounds
		expect(round?.marks.map(({ number }) => number)).toEqual(
			Array.from(
				{
					length: 30,
				},
				(_, index) => index + 1,
			),
		)
		expect(new Set(round?.marks.map(({ comment }) => comment)).size).toBe(30)
		expect(
			(
				await readdir(directory, {
					recursive: true,
				})
			).filter((name) => /\.(lock|tmp)$/u.test(name)),
		).toEqual([])
	})

	it('never reuses a deleted number, and takes its screenshots along', async () => {
		const { mark, round } = await store.create(newMark(), {
			crop: shot(),
			screen: shot(),
		})
		await store.remove(round, mark.id)
		expect(await readdir(join(directory, round))).toEqual([
			'round.json',
		])

		expect((await made()).number).toBe(2)
	})

	it('releases the lock of a server that crashed', async () => {
		const lock = join(directory, '.lock')
		await writeFile(lock, 'whoever crashed')
		const past = new Date(Date.now() - 60_000)
		await utimes(lock, past, past)

		await expect(made()).resolves.toMatchObject({
			number: 1,
		})
	})
})

describe('a file with a problem', () => {
	const conflicted = (text: string) =>
		text.replace(
			/ {2}"status": "open",\n/u,
			'<<<<<<< HEAD\n  "status": "approved",\n=======\n  "status": "reopened",\n>>>>>>> bruno\n',
		)

	it('in conflict is named, the others go on, and nothing writes over it', async () => {
		const first = await made()
		const second = await made()
		const path = pathOf(second)
		const text = conflicted(await readFile(path, 'utf8'))
		await writeFile(path, text)

		const [round] = (await store.read()).rounds
		const name = `${second.round}/${second.id}.json`
		expect(round).toMatchObject({
			conflicts: [
				name,
			],
			marks: [
				{
					id: first.id,
				},
			],
			problems: [
				`${name} has a merge conflict. What is in it comes back once it is solved.`,
			],
		})
		await expect(
			store.change(second.round, second.id, {
				action: 'approve',
			}),
		).rejects.toThrow(/merge conflict/u)

		// Its number is still counted.
		expect((await made()).number).toBe(3)
		expect(await readFile(path, 'utf8')).toBe(text)
	})

	it('when it is the one of the round, the marks stay and the next one opens another', async () => {
		const { round } = await made()
		const path = join(directory, round, 'round.json')
		await writeFile(path, '<<<<<<< HEAD\n{}\n=======\n{ }\n>>>>>>> bruno\n')

		expect((await store.read()).rounds).toMatchObject([
			{
				conflicts: [
					`${round}/round.json`,
				],
				marks: [
					{
						number: 1,
					},
				],
				mine: false,
			},
		])
		const next = await made()
		expect(next.number).toBe(2)
		expect(next.round).toMatch(/^2026-12-22-round-2-/u)
	})

	it('names the mark that cannot be read, and leaves it as it is', async () => {
		const first = await made()
		const second = await made()
		await agentWrites(first, {
			status: 'finished',
		})

		const [round] = (await store.read()).rounds
		expect(round?.marks.map(({ id }) => id)).toEqual([
			second.id,
		])
		expect(round?.problems).toEqual([
			expect.stringMatching(/could not read mark 1\. status/u),
		])
		expect((await readJson(pathOf(first))).status).toBe('finished')
	})

	it('that is not JSON is not written over', async () => {
		const place = await made()
		await writeFile(pathOf(place), '{ "number": 1,')

		await expect(
			store.change(place.round, place.id, {
				action: 'reply',
				comment: 'Yes',
			}),
		).rejects.toThrow(/not valid JSON/u)
		expect(await readFile(pathOf(place), 'utf8')).toBe('{ "number": 1,')
	})
})

describe('reading', () => {
	it('starts empty', async () => {
		await expect(store.read()).resolves.toEqual({
			rounds: [],
		})
	})

	it.each([
		[
			'../secret',
			'a.png',
		],
		[
			'2026-12-22-round-1',
			'../../secret.png',
		],
		[
			'2026-12-22-round-1',
			'round.json',
		],
		[
			'2026-12-22-round-1',
			'.lock',
		],
	])('refuses to leave the folder: %s %s', async (round, name) => {
		await expect(store.screenshot(round, name)).rejects.toThrow('Invalid file.')
	})

	it.each([
		[
			'..',
			'1',
		],
		[
			'../2026-12-22-round-1',
			'1',
		],
		[
			'2026-12-22-round-1',
			'../1',
		],
		[
			'2026-12-22-round-1',
			'..',
		],
	])(
		'refuses to change a mark outside the folder: %s %s',
		async (round, id) => {
			await expect(store.remove(round, id)).rejects.toThrow('Invalid mark.')
			await expect(
				store.change(round, id, {
					action: 'approve',
				}),
			).rejects.toThrow('Invalid mark.')
		},
	)
})

describe('life of a mark', () => {
	it('approves only what was resolved', async () => {
		const place = await made()
		const approve = () =>
			store.change(place.round, place.id, {
				action: 'approve',
			})

		await expect(approve()).rejects.toThrow(/Only a resolved mark/u)
		await agentWrites(place, RESOLVED)
		await expect(approve()).resolves.toMatchObject({
			status: 'approved',
		})
	})

	it('reopening keeps the comment, who said it and the earlier attempt', async () => {
		const place = await made()
		await agentWrites(place, RESOLVED)

		await expect(
			storeOf('Bruno Reis').change(place.round, place.id, {
				action: 'reopen',
				comment: 'Too light now',
			}),
		).resolves.toMatchObject({
			created_by: 'Ana Lopes',
			messages: [
				{
					author: 'owner',
					created_by: 'Bruno Reis',
					text: 'Too light now',
				},
			],
			previous_resolutions: [
				{
					note_from_agent: 'extra',
					summary: 'Blue button.',
				},
			],
			resolution: null,
			status: 'reopened',
		})
	})

	it('after Done, the next mark opens another round and keeps counting', async () => {
		const { round } = await made()
		await expect(store.finish()).resolves.toEqual({
			marks: 1,
		})
		const next = await made()

		expect(next.round).toMatch(/^2026-12-22-round-2-/u)
		expect(next.number).toBe(2)
		expect(
			(await readJson(join(directory, round, 'round.json'))).finished_at,
		).toBe(DAY.toISOString())
	})
})

describe('more than one person', () => {
	it('each has their own round, and Done closes only theirs', async () => {
		const bruno = storeOf('Bruno Reis')
		const anas = await made()
		const brunos = await made({}, bruno)

		expect(brunos.round).not.toBe(anas.round)
		expect((await bruno.read()).rounds.map(({ mine }) => mine)).toEqual([
			false,
			true,
		])
		await bruno.finish()
		await expect(bruno.finish()).rejects.toThrow(/already closed/u)
		expect((await made()).round).toBe(anas.round)
	})

	it('a number both gave stays with the oldest, on every computer', async () => {
		const at = (minute: number) => new Date(2026, 11, 22, 14, minute)
		const other = join(directory, 'other')
		await mkdir(other)
		const mine = join(directory, 'mine')
		await mkdir(mine)

		for (const [folder, name, minute] of [
			[
				mine,
				'Ana Lopes',
				5,
			],
			[
				other,
				'Bruno Reis',
				1,
			],
		] as const) {
			for (const step of [
				0,
				1,
			]) {
				await storeOf(name, folder, at(minute + step)).create(
					newMark({
						comment: `${name} ${step}`,
					}),
					NO_PRINTS,
				)
			}
		}

		// What git does: each gets the files of the other.
		const before = join(directory, 'before')
		await cp(other, before, {
			recursive: true,
		})
		await cp(mine, other, {
			recursive: true,
		})
		await cp(before, mine, {
			recursive: true,
		})

		const stores = [
			storeOf('Ana Lopes', mine),
			storeOf('Bruno Reis', other),
		]
		await Promise.all(stores.map((item) => item.settle()))

		for (const item of stores) {
			expect(await numbersIn(item)).toEqual([
				'1 Bruno Reis 0',
				'2 Bruno Reis 1',
				'3 Ana Lopes 0',
				'4 Ana Lopes 1',
			])
		}

		// The same bytes: the next merge has nothing to say about them.
		const texts = async (folder: string) =>
			Promise.all(
				(
					await readdir(folder, {
						recursive: true,
					})
				)
					.filter((name) => name.endsWith('.json'))
					.sort()
					.map((name) => readFile(join(folder, name), 'utf8')),
			)
		expect(await texts(mine)).toEqual(await texts(other))
	})

	it('puts back on its lines what an agent wrote its own way', async () => {
		const place = await made()
		const text = await readFile(pathOf(place), 'utf8')
		await writeFile(
			pathOf(place),
			JSON.stringify(
				Object.fromEntries(Object.entries(JSON.parse(text)).reverse()),
			),
		)
		await store.settle()

		expect(await readFile(pathOf(place), 'utf8')).toBe(text)
	})

	it('waits for a conflict to be solved before giving another number', async () => {
		const first = await made()
		const second = await made({
			comment: 'Repeated',
		})
		const third = await made()
		await agentWrites(second, {
			created_at: '2026-12-23T10:00:00.000Z',
			number: 1,
		})
		const text = await readFile(pathOf(third), 'utf8')
		await writeFile(
			pathOf(third),
			`<<<<<<< HEAD\n${text}=======\n${text}>>>>>>> bruno\n`,
		)
		await store.settle()
		expect((await readJson(pathOf(second))).number).toBe(1)

		await writeFile(pathOf(third), text)
		await store.settle()
		expect((await readJson(pathOf(first))).number).toBe(1)
		expect((await readJson(pathOf(second))).number).toBe(4)
	})
})

/** Written by the versions that named files in Portuguese and had a `kind`. */
describe('rounds from earlier versions', () => {
	const OLD = '2026-12-22-rodada-4'

	const oldRound = (finishedAt: string | null) => ({
		finished_at: finishedAt,
		last_number: 153,
		marks: [
			{
				...newMark(),
				created_at: '2026-12-22T10:00:00.000Z',
				kind: 'defect',
				messages: [],
				number: 153,
				previous_resolutions: [],
				resolution: {
					resolved_at: '2026-12-22T11:00:00.000Z',
					screens: [
						{
							screenshot: '153-depois.png',
						},
					],
					summary: 'Blue button.',
				},
				screenshots: {
					crop: '153-recorte.png',
					screen: '153-tela.png',
				},
				status: 'resolved',
			},
		],
		round: OLD,
		started_at: '2026-12-22T09:00:00.000Z',
		version: 1,
	})

	async function writeOld(finishedAt: string | null) {
		await mkdir(join(directory, OLD))
		const text = JSON.stringify(oldRound(finishedAt))
		await writeFile(join(directory, OLD, 'review.json'), text)
		await writeFile(join(directory, OLD, '153-tela.png'), PNG)

		return text
	}

	it('are listed whole, and reading them writes nothing', async () => {
		const text = await writeOld(null)
		const { rounds } = await store.read()

		expect(rounds).toMatchObject([
			{
				marks: [
					{
						number: 153,
						screenshots: {
							screen: '153-tela.png',
						},
					},
				],
				problems: [],
				round: OLD,
			},
		])
		await expect(store.screenshot(OLD, '153-tela.png')).resolves.toEqual(PNG)
		expect(await readFile(join(directory, OLD, 'review.json'), 'utf8')).toBe(
			text,
		)
	})

	it('are approved and reopened in place, keeping what only they have', async () => {
		await writeOld(null)
		await store.change(OLD, '153', {
			action: 'approve',
		})
		expect(
			(await readJson(join(directory, OLD, 'review.json'))).marks[0],
		).toMatchObject({
			kind: 'defect',
			status: 'approved',
		})

		await store.change(OLD, '153', {
			action: 'reopen',
			comment: 'Still wrong',
		})
		expect(
			(await readJson(join(directory, OLD, 'review.json'))).marks[0],
		).toMatchObject({
			kind: 'defect',
			previous_resolutions: [
				{
					screens: [
						{
							screenshot: '153-depois.png',
						},
					],
				},
			],
			screenshots: {
				crop: '153-recorte.png',
				screen: '153-tela.png',
			},
			status: 'reopened',
		})
	})

	it('an open one closes with Done, and the next mark goes to a round of files', async () => {
		await writeOld(null)
		const next = await made()

		expect(next.number).toBe(154)
		expect(next.round).toMatch(/^2026-12-22-round-5-/u)
		expect((await store.read()).rounds.map(({ mine }) => mine)).toEqual([
			true,
			true,
		])
		await expect(store.finish()).resolves.toEqual({
			marks: 2,
		})
		const list = await readJson(join(directory, OLD, 'review.json'))
		expect(list.finished_at).toBe(DAY.toISOString())
		expect(list.marks).toHaveLength(1)
	})

	it('a mark is deleted from the list, and its number stays used', async () => {
		await writeOld(null)
		await store.remove(OLD, '153')

		expect(await readdir(join(directory, OLD))).toEqual([
			'review.json',
		])
		expect((await made()).number).toBe(154)
	})
})
