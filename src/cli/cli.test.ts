import { writeFileSync } from 'node:fs'
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { convert } from './convert.js'
import { dropScreenshots } from './drop-screenshots.js'
import { hasCwebp } from './images.js'

import { CaseFileSchema } from '../case-schema.js'
import { MarkSchema, type NewMark, RoundSchema } from '../schema.js'
import { createReviewStore } from '../server/store.js'

/** One dot: the smallest PNG there is. */
const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
	'base64',
)
const ROUND = '2026-12-22-rodada-1'
const canWriteWebp = await hasCwebp()

const listed = (number: number, change: object = {}) => ({
	app: 'shop',
	comment: `Mark ${number}`,
	component_files: {},
	components: [],
	created_at: `2026-12-22T10:0${number}:00.000Z`,
	element: null,
	kind: 'defect',
	mark: null,
	messages: [],
	number,
	page_title: 'Orders',
	previous_resolutions: [],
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
	...change,
})

let directory: string
let said: string[]

const say = (line: string) => {
	said.push(line)
}
const readJson = async (...path: string[]) =>
	JSON.parse(await readFile(join(directory, ...path), 'utf8'))
const neighbors = async () =>
	(await readdir(dirname(directory))).filter((name) => name !== '.review')
const run = (dryRun = false, tell = say) =>
	convert({
		author: 'Ana Lopes',
		directory,
		dryRun,
		say: tell,
	})

async function writeList(marks: object[], finished = true) {
	await mkdir(join(directory, ROUND), {
		recursive: true,
	})
	await writeFile(
		join(directory, ROUND, 'review.json'),
		JSON.stringify({
			finished_at: finished ? '2026-12-22T12:00:00.000Z' : null,
			last_number: 7,
			marks,
			round: ROUND,
			started_at: '2026-12-22T09:00:00.000Z',
			version: 1,
		}),
	)
}

beforeEach(async () => {
	directory = join(await mkdtemp(join(tmpdir(), 'convert-')), '.review')
	said = []
})

afterEach(async () => {
	await rm(dirname(directory), {
		force: true,
		recursive: true,
	})
})

describe('convert', () => {
	it('gives each mark its file, keeps everything in it, and puts a name on it', async () => {
		await writeList([
			listed(1, {
				messages: [
					{
						author: 'owner',
						text: 'Not yet',
					},
					{
						author: 'agent',
						text: 'Which one?',
					},
				],
			}),
			listed(3),
		])
		await run()

		expect((await readdir(join(directory, ROUND))).sort()).toEqual([
			'001.json',
			'003.json',
			'round.json',
		])
		const mark = await readJson(ROUND, '001.json')
		expect(MarkSchema.safeParse(mark).success).toBe(true)
		expect(mark).toEqual({
			...listed(1),
			created_by: 'Ana Lopes',
			id: '001',
			messages: [
				{
					author: 'owner',
					created_by: 'Ana Lopes',
					text: 'Not yet',
				},
				{
					author: 'agent',
					text: 'Which one?',
				},
			],
		})
		expect(RoundSchema.parse(await readJson(ROUND, 'round.json'))).toEqual({
			finished_at: '2026-12-22T12:00:00.000Z',
			last_number: 7,
			round: ROUND,
			started_at: '2026-12-22T09:00:00.000Z',
			started_by: 'Ana Lopes',
			version: 2,
		})
	})

	it('the numbers go on from the last one ever used', async () => {
		await writeList([
			listed(1),
		])
		await run()
		const { mark } = await createReviewStore(directory).create(
			listed(1) as unknown as NewMark,
			{
				crop: null,
				screen: null,
			},
		)

		expect(mark.number).toBe(8)
	})

	it('keeps the old folder next to it, out of git, and leaves the `.gitignore` behind', async () => {
		await writeList([
			listed(1),
		])
		await writeFile(join(directory, '.gitignore'), '*\n')
		const list = await readJson(ROUND, 'review.json')
		await run()

		expect(await readdir(directory)).toEqual([
			ROUND,
		])
		const [old = '', ...others] = await neighbors()
		expect(others).toEqual([])
		expect(old).toMatch(/^\.review-old-\d+$/u)
		expect(await readJson('..', old, ROUND, 'review.json')).toEqual(list)
		expect(
			await readFile(join(dirname(directory), old, '.gitignore'), 'utf8'),
		).toBe('*\n')

		await run()
		expect(said.at(-1)).toMatch(/^Nothing to convert/u)
	})

	it('signs the answers to the cases, and keeps what the bar cannot read', async () => {
		const words = {
			given: 'The order is paid',
			then: 'It can be refunded',
		}
		const answered = {
			...words,
			answered_at: '2026-12-22T10:00:00.000Z',
			group: 'Refund',
			id: 'refund-paid',
			kind: 'decision',
			last_answer: {
				...words,
				answered_at: '2026-12-22T10:00:00.000Z',
				status: 'right',
			},
			path: '/orders/:id',
			status: 'right',
		}
		await writeList([
			listed(1),
		])
		await mkdir(join(directory, 'cases'))
		await writeFile(
			join(directory, 'cases', 'order.json'),
			JSON.stringify({
				cases: [
					answered,
				],
				feature: 'Orders',
				version: 1,
			}),
		)
		await writeFile(join(directory, 'cases', 'broken.json'), '{')
		await run()

		const file = await readJson('cases', 'order.json')
		expect(CaseFileSchema.safeParse(file).success).toBe(true)
		expect(file.cases).toEqual([
			{
				...answered,
				last_answer: {
					...answered.last_answer,
					answered_by: 'Ana Lopes',
				},
			},
		])
		expect(
			await readFile(join(directory, 'cases', 'broken.json'), 'utf8'),
		).toBe('{')
	})

	it('a dry run and a broken list change nothing', async () => {
		await writeList([
			listed(1),
		])
		const list = await readJson(ROUND, 'review.json')
		await run(true)
		expect(said.at(-1)).toMatch(/nothing changed/u)
		expect(await readJson(ROUND, 'review.json')).toEqual(list)
		expect(await neighbors()).toEqual([])

		await writeFile(join(directory, ROUND, 'review.json'), '{')
		await expect(run()).rejects.toThrow(/not valid JSON/u)
		expect(await neighbors()).toEqual([])
	})

	it('stops when someone writes to the folder meanwhile', async () => {
		await writeList([
			listed(1),
		])
		// It speaks along the way, once it has read the folder.
		const writeLate = () =>
			writeFileSync(join(directory, ROUND, 'late.txt'), 'late')

		await expect(run(false, writeLate)).rejects.toThrow(/meanwhile/u)
		expect(await neighbors()).toEqual([])
		expect((await readJson(ROUND, 'review.json')).marks).toHaveLength(1)
	})

	it.skipIf(!canWriteWebp)(
		'writes the screenshots in WebP, by the name the record has',
		async () => {
			await writeList([
				listed(1, {
					resolution: {
						screens: [
							{
								screenshot: '001-depois.png',
							},
						],
						summary: 'Done.',
					},
					screenshots: {
						crop: '001-recorte.png',
						screen: '001-tela.png',
					},
					status: 'resolved',
				}),
			])

			for (const name of [
				'depois',
				'recorte',
			]) {
				await writeFile(join(directory, ROUND, `001-${name}.png`), PNG)
			}

			await run()
			expect(await readJson(ROUND, '001.json')).toMatchObject({
				resolution: {
					screens: [
						{
							screenshot: '001-depois.webp',
						},
					],
				},
				screenshots: {
					crop: '001-recorte.webp',
					// It was not there: nothing to write again.
					screen: '001-tela.png',
				},
			})
			const image = await readFile(join(directory, ROUND, '001-recorte.webp'))
			expect(image.toString('latin1', 8, 12)).toBe('WEBP')
			expect(said).toContain(
				'1 screenshots were not in the folder before either.',
			)
		},
	)
})

describe('drop-screenshots', () => {
	const drop = (dryRun = false) =>
		dropScreenshots({
			directory: join(directory, ROUND),
			dryRun,
			say,
		})
	const approved = {
		screenshots: {
			crop: null,
			screen: '001-tela.png',
		},
		status: 'approved',
	}

	it('deletes only the images, and only when everything was approved', async () => {
		await writeList([
			listed(1, approved),
			listed(2),
		])
		await writeFile(join(directory, ROUND, '001-tela.png'), PNG)
		await expect(drop()).rejects.toThrow('Not approved yet: 2.')

		await writeList(
			[
				listed(1, approved),
			],
			false,
		)
		await expect(drop()).rejects.toThrow(/not closed yet/u)

		await writeList([
			listed(1, approved),
		])
		await drop(true)
		expect(await readdir(join(directory, ROUND))).toHaveLength(2)

		await drop()
		expect(await readdir(join(directory, ROUND))).toEqual([
			'review.json',
		])
		expect(said).toContain(`Deleted ${ROUND}/001-tela.png`)
		expect((await readJson(ROUND, 'review.json')).marks[0].screenshots).toEqual(
			approved.screenshots,
		)
	})

	it('refuses a folder that is not of a round', async () => {
		await mkdir(directory)
		await expect(
			dropScreenshots({
				directory,
				dryRun: false,
				say,
			}),
		).rejects.toThrow(/not the folder of a round/u)
	})
})
