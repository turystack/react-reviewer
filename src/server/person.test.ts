import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, expect, it, vi } from 'vitest'

import { createPerson, personFrom } from './person.js'

afterEach(() => {
	vi.useRealTimers()
})

it.each([
	[
		'Ana Lopes\n',
		'Ana Lopes',
	],
	[
		'\n',
		'Someone',
	],
	[
		'ana@example.com\n',
		'Someone',
	],
	[
		'Ana <ana@example.com>\n',
		'Someone',
	],
])('the name %j in git is %j', (output, name) => {
	expect(personFrom(output)).toBe(name)
})

it('reads the name of the repository the folder is in', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'person-'))
	const git = (...options: string[]) =>
		execFileSync('git', options, {
			cwd: directory,
		})

	try {
		git('init', '--quiet')
		git('config', 'user.name', 'Bruno Reis')

		await expect(createPerson(directory)()).resolves.toBe('Bruno Reis')
		await expect(createPerson(join(directory, 'gone'))()).resolves.toBe(
			'Someone',
		)
	} finally {
		await rm(directory, {
			force: true,
			recursive: true,
		})
	}
})

it('asks git again only after a while: the name may change with the server on', async () => {
	vi.useFakeTimers({
		toFake: [
			'Date',
		],
	})
	const directory = await mkdtemp(join(tmpdir(), 'person-'))
	const git = (...options: string[]) =>
		execFileSync('git', options, {
			cwd: directory,
		})

	try {
		git('init', '--quiet')
		git('config', 'user.name', 'Bruno Reis')
		const person = createPerson(directory)
		expect(await person()).toBe('Bruno Reis')

		git('config', 'user.name', 'Ana Lopes')
		vi.advanceTimersByTime(30_000)
		expect(await person()).toBe('Bruno Reis')
		vi.advanceTimersByTime(1)
		expect(await person()).toBe('Ana Lopes')
	} finally {
		await rm(directory, {
			force: true,
			recursive: true,
		})
	}
})
