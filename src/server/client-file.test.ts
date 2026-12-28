import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { afterEach, expect, it, vi } from 'vitest'

import { readClientFile } from './client-file.js'

vi.mock('node:fs/promises', () => ({
	readFile: vi.fn(),
}))

afterEach(() => {
	vi.resetAllMocks()
})

it('gives a compiled file of the bar as it is', async () => {
	const code = Buffer.from('gate')
	vi.mocked(readFile).mockResolvedValue(code)

	expect(await readClientFile('gate.js')).toBe(code)
	expect(fileURLToPath(vi.mocked(readFile).mock.calls[0]?.[0] as URL)).toMatch(
		/[/\\]client[/\\]gate\.js$/u,
	)
})

it('has nothing for a file that was never compiled', async () => {
	vi.mocked(readFile).mockRejectedValue(new Error('ENOENT'))

	expect(await readClientFile('other.js')).toBeNull()
})

it.each([
	'../server/routes.js',
	'gate.ts',
	'gate.js.map',
	'',
])('does not even look for %j', async (name) => {
	expect(await readClientFile(name)).toBeNull()
	expect(readFile).not.toHaveBeenCalled()
})
