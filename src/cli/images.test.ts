import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { hasCwebp, toWebp } from './images.js'

let directory: string

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), 'images-'))
	vi.stubEnv('PATH', directory)
})

afterEach(async () => {
	vi.unstubAllEnvs()
	await rm(directory, {
		force: true,
		recursive: true,
	})
})

/** A `cwebp` that only writes down what it was asked for. */
async function install() {
	const path = join(directory, 'cwebp')
	await writeFile(
		path,
		`#!/bin/sh\nprintf '%s\\n' "$@" > '${join(directory, 'asked.txt')}'\n`,
	)
	await chmod(path, 0o755)
}

/** The first bytes of a PNG, as wide as it says. */
function pngOf(width: number): Buffer {
	const bytes = Buffer.alloc(24)
	bytes.write('\x89PNG\r\n\x1A\n', 'latin1')
	bytes.write('IHDR', 12, 'latin1')
	bytes.writeUInt32BE(width, 16)

	return bytes
}

async function askedFor(name: string, content: Buffer) {
	await install()
	const from = join(directory, name)
	const to = join(directory, 'out.webp')
	await writeFile(from, content)
	await toWebp(from, to)

	return (await readFile(join(directory, 'asked.txt'), 'utf8'))
		.trim()
		.replace(from, '<from>')
		.replace(to, '<to>')
		.split('\n')
}

it('knows whether `cwebp` is installed', async () => {
	expect(await hasCwebp()).toBe(false)
	await install()
	expect(await hasCwebp()).toBe(true)
})

it.each([
	[
		'a PNG as wide as the bar saves',
		'001.png',
		pngOf(1728),
	],
	[
		'another format, which does not say its width there',
		'001.jpg',
		Buffer.alloc(24, 0xff),
	],
])('keeps the size of %s', async (_, name, content) => {
	expect(await askedFor(name, content)).toEqual([
		'-quiet',
		'-q',
		'80',
		'<from>',
		'-o',
		'<to>',
	])
})

it('makes a wider PNG as wide as the bar saves', async () => {
	expect(await askedFor('001.png', pngOf(3456))).toEqual([
		'-quiet',
		'-q',
		'80',
		'-resize',
		'1728',
		'0',
		'<from>',
		'-o',
		'<to>',
	])
})
