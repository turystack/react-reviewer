import { readFile } from 'node:fs/promises'
import { SourceMap } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PLACE = /^\/_next\/((?:static|server)\/.+\.js):(\d+):(\d+)$/u

/**
 * Next bundles in development too: the page only knows a place in a chunk.
 * The map next to the chunk says which file it was, `null` when it is not one
 * of the project's.
 */
export async function sourceFileOf(
	folder: string,
	address: string,
): Promise<string | null> {
	const [, chunk = '', line, column] = PLACE.exec(address) ?? []

	if (!chunk || chunk.split('/').includes('..')) {
		return null
	}

	const map = await readFile(join(folder, `${chunk}.map`), 'utf8')
		.then((text) => new SourceMap(JSON.parse(text)))
		.catch(() => null)
	const origin = map?.findOrigin(Number(line), Number(column))
	const file =
		origin && 'fileName' in origin && origin.fileName?.startsWith('file://')
			? fileURLToPath(origin.fileName)
			: null

	return file?.includes('/node_modules/') ? null : file
}
