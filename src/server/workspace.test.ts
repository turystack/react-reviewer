import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { searchForWorkspaceRoot } from 'vite'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { workspaceRootOf } from './workspace.js'

let root: string
let app: string

beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), 'workspace-')))
	app = join(root, 'apps', 'shop')
	await mkdir(app, {
		recursive: true,
	})
	await writeFile(join(app, 'package.json'), '{}')
})

afterEach(async () => {
	await rm(root, {
		force: true,
		recursive: true,
	})
})

it.each([
	[
		'pnpm-workspace.yaml',
		'packages: []',
	],
	[
		'lerna.json',
		'{}',
	],
	[
		'package.json',
		'{ "workspaces": ["apps/*"] }',
	],
	[
		'deno.json',
		'{ "workspace": ["apps/*"] }',
	],
])('finds the root by %s, the same one as Vite', async (name, content) => {
	await writeFile(join(root, name), content)

	expect(workspaceRootOf(app)).toBe(root)
	expect(workspaceRootOf(app)).toBe(searchForWorkspaceRoot(app))
})

it('is the package itself outside of a workspace', () => {
	expect(workspaceRootOf(app)).toBe(app)
	expect(workspaceRootOf(app)).toBe(searchForWorkspaceRoot(app))
})
