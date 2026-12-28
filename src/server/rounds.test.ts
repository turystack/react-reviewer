import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, expect, it } from 'vitest'

import { createRoundReader, recordText, roundNames } from './rounds.js'

const ROUND = '2026-12-22-round-1-k2f9'
const OLD_ROUND = '2026-12-21-rodada-1'

const record = {
	app: 'shop',
	comment: 'A general rule',
	component_files: {},
	components: [],
	created_at: '2026-12-22T10:00:00.000Z',
	element: null,
	mark: null,
	number: 1,
	page_title: 'Orders',
	resolution: null,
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
	screenshots: {
		crop: null,
		screen: null,
	},
	scroll: {
		containers: [],
		window: {
			x: 0,
			y: 0,
		},
	},
	status: 'open',
	url: 'http://shop.localhost/orders',
}
const head = {
	finished_at: null,
	round: ROUND,
	started_at: '2026-12-22T09:00:00.000Z',
	started_by: 'Ana Lopes',
	version: 2,
}

let directory: string

const write = async (round: string, name: string, content: object) => {
	await mkdir(join(directory, round), {
		recursive: true,
	})
	await writeFile(join(directory, round, name), recordText(content))
}

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), 'rounds-'))
})

afterEach(async () => {
	await rm(directory, {
		force: true,
		recursive: true,
	})
})

it('puts the rounds in order: by day, by number, then by name', async () => {
	const names = [
		'2026-12-21-rodada-3',
		'2026-12-22-round-2-b',
		'2026-12-22-round-2-c',
		'2026-12-22-round-10-a',
		'2027-01-02-round-1-a',
	]

	for (const name of [
		...names.toReversed(),
		'cases',
		'2026-12-22',
	]) {
		await mkdir(join(directory, name))
	}
	await writeFile(join(directory, '2026-12-22-round-3'), 'not a folder')

	expect(await roundNames(directory)).toEqual(names)
})

it('there are no rounds before the folder exists, and a file in its place is an error', async () => {
	expect(await roundNames(join(directory, 'gone'))).toEqual([])
	await writeFile(join(directory, 'file'), '')
	await expect(roundNames(join(directory, 'file'))).rejects.toMatchObject({
		code: 'ENOTDIR',
	})
})

it('a folder with no record in it is not a round', async () => {
	await mkdir(join(directory, OLD_ROUND))
	await writeFile(join(directory, OLD_ROUND, '001-screen.png'), '')
	await write(ROUND, 'round.json', head)

	expect(await createRoundReader(directory)()).toMatchObject([
		{
			finished_at: null,
			isList: false,
			isOpen: true,
			marks: [],
			round: ROUND,
			started_by: 'Ana Lopes',
		},
	])
})

it('lists the marks by number, and by name when two have the same', async () => {
	await write(ROUND, 'round.json', head)

	for (const [id, number] of [
		[
			'a',
			12,
		],
		[
			'c',
			2,
		],
		[
			'b',
			2,
		],
	] as const) {
		await write(ROUND, `${id}.json`, {
			...record,
			number,
		})
	}

	const [round] = await createRoundReader(directory)()
	expect(round?.marks.map(({ id }) => id)).toEqual([
		'b',
		'c',
		'a',
	])
	expect(round?.highest).toBe(12)
})

it('gives each mark of an old list a name of its own, and says which it could not read', async () => {
	await write(OLD_ROUND, 'review.json', {
		finished_at: '2026-12-21T18:00:00.000Z',
		marks: [
			record,
			record,
			'a loose text',
			{
				...record,
				number: 4,
				status: 'maybe',
			},
			{
				comment: 'No number',
			},
		],
	})

	const [round] = await createRoundReader(directory)()
	expect(round).toMatchObject({
		finished_at: '2026-12-21T18:00:00.000Z',
		isList: true,
		isOpen: false,
		started_by: null,
	})
	expect(round?.marks.map(({ id }) => id)).toEqual([
		'001',
		'001-2',
	])
	const file = `${OLD_ROUND}/review.json: could not read mark`
	expect(round?.problems).toEqual([
		expect.stringContaining(`${file} item-3. record: `),
		expect.stringContaining(`${file} 4. status: `),
		expect.stringContaining(`${file} item-5. `),
	])
})

it('a list without marks is a round without marks', async () => {
	await write(OLD_ROUND, 'review.json', {
		finished_at: null,
	})

	expect(await createRoundReader(directory)()).toMatchObject([
		{
			highest: 0,
			isOpen: true,
			marks: [],
			problems: [],
		},
	])
})

it('a mark with a file of its own is no longer the one of the list', async () => {
	await write(OLD_ROUND, 'review.json', {
		marks: [
			record,
		],
	})
	await write(OLD_ROUND, '001.json', {
		...record,
		comment: 'Written again',
	})

	const [round] = await createRoundReader(directory)()
	expect(round?.marks.map(({ comment }) => comment)).toEqual([
		'Written again',
	])
	expect(round?.files.get('001')).toBe(`${OLD_ROUND}/001.json`)
})

it('reads a file again when it changes, and only then', async () => {
	await write(ROUND, 'round.json', head)
	await write(ROUND, 'a.json', record)
	await write(ROUND, 'b.json', record)
	const read = createRoundReader(directory)
	const [before] = await read()
	await write(ROUND, 'a.json', {
		...record,
		status: 'approved',
	})
	const [after] = await read()

	expect(after?.marks.map(({ id, status }) => `${id} ${status}`)).toEqual([
		'a approved',
		'b open',
	])
	expect(after?.marks[1]).toBe(before?.marks[1])
})
