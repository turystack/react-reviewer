import {
	chmod,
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

import { convert } from './convert.js'

const ROUND = '2026-12-22-round-1'

let parent: string
let directory: string
let programs: string
let said: string[]

const listed = (number: number, change: object = {}) => ({
	app: 'shop',
	comment: `Mark ${number}`,
	component_files: {},
	components: [],
	created_at: `2026-12-22T10:0${number}:00.000Z`,
	element: null,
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

const run = () =>
	convert({
		author: 'Ana Lopes',
		directory,
		dryRun: false,
		say: (line) => {
			said.push(line)
		},
	})

const put = (path: string, content: string) =>
	writeFile(join(directory, path), content)

const read = (path: string) => readFile(join(directory, path), 'utf8')

const writeList = (...marks: object[]) =>
	put(
		join(ROUND, 'review.json'),
		JSON.stringify({
			finished_at: null,
			marks,
			round: ROUND,
			started_at: '2026-12-22T09:00:00.000Z',
			version: 1,
		}),
	)

/** A `cwebp` that writes this in the place of the image. */
async function installCwebp(written: string) {
	const path = join(programs, 'cwebp')
	await writeFile(
		path,
		`#!/bin/sh\nfor to; do :; done\n[ "$1" = -version ] || printf '${written}' > "$to"\n`,
	)
	await chmod(path, 0o755)
}

beforeEach(async () => {
	parent = await mkdtemp(join(tmpdir(), 'convert-'))
	directory = join(parent, '.review')
	programs = join(parent, 'programs')
	said = []
	await mkdir(programs)
	await mkdir(join(directory, ROUND), {
		recursive: true,
	})
	vi.stubEnv('PATH', programs)
})

afterEach(async () => {
	vi.unstubAllEnvs()
	await rm(parent, {
		force: true,
		recursive: true,
	})
})

const pictured = {
	screenshots: {
		crop: '001-crop.png',
		screen: '001-crop.jpg',
	},
}

it('asks for `cwebp` before it starts, and only when there are images', async () => {
	await writeList(listed(1, pictured))
	await put(join(ROUND, '001-crop.png'), 'image')
	await expect(run()).rejects.toThrow(/It takes `cwebp`/u)
	expect(await readdir(parent)).toEqual([
		'.review',
		'programs',
	])

	await rm(join(directory, ROUND, '001-crop.png'))
	await run()
	expect(said.at(-1)).toMatch(/^Done\./u)
})

it('two images that would get the same name do not take the place of each other', async () => {
	await installCwebp('webp')
	await writeList(listed(1, pictured))
	await put(join(ROUND, '001-crop.jpg'), 'a jpeg')
	await put(join(ROUND, '001-crop.png'), 'a png')
	await run()

	expect(JSON.parse(await read(join(ROUND, '001.json'))).screenshots).toEqual({
		crop: '001-crop.png',
		screen: '001-crop.webp',
	})
	expect(await read(join(ROUND, '001-crop.png'))).toBe('a png')
	expect(await read(join(ROUND, '001-crop.webp'))).toBe('webp')
})

it('changes nothing when an image came out empty', async () => {
	await installCwebp('')
	await writeList(listed(1, pictured))
	await put(join(ROUND, '001-crop.png'), 'a png')

	await expect(run()).rejects.toThrow(
		`The copy is not the same: ${ROUND}/001-crop.png.`,
	)
	expect(await read(join(ROUND, '001-crop.png'))).toBe('a png')
	expect(await readdir(parent)).toEqual([
		'.review',
		'programs',
	])
})

it('a mark with its own file already was changed there: the list does not win', async () => {
	await writeList(listed(1), listed(2))
	const own = JSON.stringify({
		...listed(1),
		comment: 'Changed since',
		created_by: 'Rui Costa',
		id: '001',
	})
	await put(join(ROUND, '001.json'), own)
	await run()

	expect(await read(join(ROUND, '001.json'))).toBe(own)
	expect(JSON.parse(await read(join(ROUND, '002.json'))).comment).toBe('Mark 2')
})

it('takes along what is not of a round, but not the lock', async () => {
	await writeList(listed(1))
	await mkdir(join(directory, 'cases', 'drafts'), {
		recursive: true,
	})
	await put(join('cases', '.lock'), '')
	await put(join('cases', 'notes.txt'), 'notes')
	await put(join('cases', 'drafts', 'order.json'), 'a draft')
	await put('.gitignore', 'drafts\n')
	await put('README.md', 'read me')
	await run()

	expect(await readdir(join(directory, 'cases'))).toEqual([
		'drafts',
		'notes.txt',
	])
	expect(await read(join('cases', 'drafts', 'order.json'))).toBe('a draft')
	expect(await read('README.md')).toBe('read me')
	// Only the one that ignored everything goes away.
	expect(await read('.gitignore')).toBe('drafts\n')
})
