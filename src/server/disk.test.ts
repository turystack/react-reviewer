import { writeFileSync } from 'node:fs'
import {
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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	createLock,
	parseObject,
	readText,
	rewrite,
	writeAtomic,
} from './disk.js'

let directory: string
let path: string

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), 'disk-'))
	path = join(directory, 'record.json')
})

afterEach(async () => {
	vi.restoreAllMocks()
	await rm(directory, {
		force: true,
		recursive: true,
	})
})

it.each([
	'[]',
	'null',
	'"text"',
	'8',
])('refuses %s, which is JSON but not an object', (text) => {
	expect(() => parseObject('order.json', text)).toThrow(
		expect.objectContaining({
			message: 'order.json is not a JSON object.',
			status: 409,
		}),
	)
})

it('a missing file has no text, and one that cannot be read is an error', async () => {
	expect(await readText(path)).toBeNull()
	await expect(readText(directory)).rejects.toMatchObject({
		code: 'EISDIR',
	})
})

it('a write that fails leaves what was there, and no temporary file', async () => {
	await mkdir(path)
	await writeFile(join(path, 'inner.txt'), 'kept')

	await expect(writeAtomic(path, 'new')).rejects.toThrow()
	expect(await readdir(directory)).toEqual([
		'record.json',
	])
	expect(await readFile(join(path, 'inner.txt'), 'utf8')).toBe('kept')
})

describe('rewriting', () => {
	it('says what is gone when the file is no longer there', async () => {
		await expect(
			rewrite(path, 'This mark was deleted.', (before) => ({
				result: null,
				text: before,
			})),
		).rejects.toMatchObject({
			message: 'This mark was deleted.',
			status: 404,
		})
	})

	it('makes the change again over what the agent wrote in between', async () => {
		await writeFile(path, 'one')
		const seen: string[] = []

		const result = await rewrite(path, 'gone', (before) => {
			seen.push(before)

			if (seen.length === 1) {
				// Stands for the agent, between the read and the swap.
				writeFileSync(path, 'one, by the agent')
			}

			return {
				result: 'done',
				text: `${before}, by the bar`,
			}
		})

		expect(seen).toEqual([
			'one',
			'one, by the agent',
		])
		expect(result).toBe('done')
		expect(await readFile(path, 'utf8')).toBe('one, by the agent, by the bar')
	})

	it('gives up on a file that never stops changing, without writing over it', async () => {
		await writeFile(path, '0')
		let changes = 0

		await expect(
			rewrite(path, 'gone', () => {
				changes += 1
				writeFileSync(path, String(changes))

				return {
					result: null,
					text: 'by the bar',
				}
			}),
		).rejects.toMatchObject({
			message: 'The file is changing right now. Try saving again.',
			status: 409,
		})
		expect(await readFile(path, 'utf8')).toBe(String(changes))
	})
})

describe('the lock', () => {
	it('lets one in at a time, and is gone in the end, also after an error', async () => {
		const locked = createLock(directory)
		const steps: string[] = []
		const work = (name: string) => async () => {
			steps.push(`${name} in`)
			await new Promise((resolve) => {
				setTimeout(resolve, 20)
			})
			steps.push(`${name} out`)
		}
		await Promise.all([
			locked(work('first')),
			locked(work('second')),
		])

		expect(steps).toHaveLength(4)
		expect(steps[1]).toBe(steps[0]?.replace('in', 'out'))
		await expect(
			locked(async () => {
				throw new Error('stopped')
			}),
		).rejects.toThrow('stopped')
		expect(await readdir(directory)).toEqual([])
	})

	it('of another server is waited for, up to a limit, and never taken', async () => {
		const lockPath = join(directory, '.lock')
		await writeFile(lockPath, 'another server')
		const start = Date.now()
		const later = new Date(start + 60_000)
		await utimes(lockPath, later, later)
		const work = vi.fn()
		vi.spyOn(Date, 'now')
			.mockReturnValue(start + 15_001)
			.mockReturnValueOnce(start)

		await expect(createLock(directory)(work)).rejects.toMatchObject({
			message: 'Another write is taking too long. Try saving again.',
			status: 503,
		})
		expect(work).not.toHaveBeenCalled()
		expect(await readFile(lockPath, 'utf8')).toBe('another server')
	})

	it('taken over by another server is not removed by the one before', async () => {
		const lockPath = join(directory, '.lock')
		await createLock(directory)(() => writeFile(lockPath, 'another server'))

		expect(await readFile(lockPath, 'utf8')).toBe('another server')
	})
})
