import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

function declares(file: string, key: string): boolean {
	try {
		return Boolean(JSON.parse(readFileSync(file, 'utf8'))[key])
	} catch {
		return false
	}
}

const isWorkspace = (folder: string) =>
	existsSync(join(folder, 'pnpm-workspace.yaml')) ||
	existsSync(join(folder, 'lerna.json')) ||
	declares(join(folder, 'package.json'), 'workspaces') ||
	declares(join(folder, 'deno.json'), 'workspace') ||
	declares(join(folder, 'deno.jsonc'), 'workspace')

/**
 * The root of the workspace an app is in, or of its package outside of one. The
 * same answer for every app of a project, whatever serves it: they share the
 * folder of the records.
 */
export function workspaceRootOf(app: string): string {
	const folders = [
		app,
	]

	for (let folder = app; dirname(folder) !== folder; ) {
		folder = dirname(folder)
		folders.push(folder)
	}

	return (
		folders.find(isWorkspace) ??
		folders.find((folder) => existsSync(join(folder, 'package.json'))) ??
		app
	)
}
