import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const ROUND = '2026-12-22-round-1'
const { argv } = process

let directory: string
let folder: string
let said: string[]
let failed: string[]

const mark = {
	app: 'shop',
	comment: 'This button should be blue',
	component_files: {},
	components: [],
	created_at: '2026-12-22T10:01:00.000Z',
	element: null,
	mark: null,
	messages: [],
	number: 1,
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
		screen: '001-screen.webp',
	},
	scroll: {
		containers: [],
		window: {
			x: 0,
			y: 0,
		},
	},
	status: 'approved',
	url: 'http://shop.localhost/orders',
}

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), 'command-'))
	folder = join(directory, '.review')
	await mkdir(join(folder, ROUND), {
		recursive: true,
	})
	await writeFile(
		join(folder, ROUND, 'review.json'),
		JSON.stringify({
			finished_at: '2026-12-22T12:00:00.000Z',
			marks: [
				mark,
			],
			round: ROUND,
			started_at: '2026-12-22T09:00:00.000Z',
			version: 1,
		}),
	)
	await writeFile(join(folder, ROUND, '001-screen.webp'), 'image')
	said = []
	failed = []
	vi.spyOn(console, 'log').mockImplementation((line) => said.push(line))
	vi.spyOn(console, 'error').mockImplementation((line) => failed.push(line))
	vi.stubEnv('GIT_CONFIG_GLOBAL', join(directory, 'gitconfig'))
	await writeFile(join(directory, 'gitconfig'), '[user]\n\tname = Ana Lopes\n')
	process.exitCode = undefined
})

afterEach(async () => {
	process.argv = argv
	process.exitCode = undefined
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
	await rm(directory, {
		force: true,
		recursive: true,
	})
})

/** The command runs when its file is read, until it says it is over. */
async function run(until: RegExp, ...given: string[]) {
	process.argv = [
		'node',
		'react-reviewer',
		...given,
	]
	vi.resetModules()
	await import('./index.js')
	await vi.waitFor(() =>
		expect(
			[
				...said,
				...failed,
			].join('\n'),
		).toMatch(until),
	)
}

const recordOf = async () =>
	JSON.parse(await readFile(join(folder, ROUND, '001.json'), 'utf8'))

it('shows how it is used when asked', async () => {
	await run(/react-reviewer <command>/u, '--help')

	expect(process.exitCode).toBe(0)
})

it.each([
	[
		'no command',
		[],
	],
	[
		'a command it does not have',
		[
			'clean',
		],
	],
	[
		'a round to drop that was not said',
		[
			'drop-screenshots',
		],
	],
	[
		'more folders than one',
		[
			'convert',
			'one',
			'two',
		],
	],
])('shows how it is used, as an error, with %s', async (_, given) => {
	await run(/react-reviewer <command>/u, ...given)

	expect(process.exitCode).toBe(1)
	expect(await readdir(join(folder, ROUND))).toContain('review.json')
})

it('refuses a folder that is not there, and an option it does not know', async () => {
	const missing = join(directory, 'nothing')
	await run(/There is no folder/u, 'convert', missing)
	expect(failed).toEqual([
		`There is no folder ${missing}.`,
	])
	expect(process.exitCode).toBe(1)

	process.exitCode = undefined
	await run(/--force/u, 'convert', '--force')
	expect(process.exitCode).toBe(1)
	expect(said).toEqual([])
})

it('converts, with the name in git or the one it is given', async () => {
	await run(/Dry run: nothing changed/u, 'convert', folder, '--dry-run')
	expect(said[0]).toBe('The marks will say they are from Ana Lopes.')
	expect(await readdir(join(folder, ROUND))).toContain('review.json')

	await run(/Done\./u, 'convert', folder, '--author', 'Rui Costa')
	expect((await recordOf()).created_by).toBe('Rui Costa')
	expect(process.exitCode).toBeUndefined()
})

it('converts the folder of the project when none is said', async () => {
	vi.spyOn(process, 'cwd').mockReturnValue(directory)
	await run(/Done\./u, 'convert')

	expect((await recordOf()).created_by).toBe('Ana Lopes')
})

it('drops the screenshots of a round', async () => {
	const round = join(folder, ROUND)
	await run(/Dry run/u, 'drop-screenshots', round, '--dry-run')
	expect(await readdir(round)).toContain('001-screen.webp')

	await run(/The records of the 1 marks stay/u, 'drop-screenshots', round)
	expect(await readdir(round)).toEqual([
		'review.json',
	])
})
