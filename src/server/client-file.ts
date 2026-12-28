import { readFile } from 'node:fs/promises'

const CLIENT = new URL('../client/', import.meta.url)

/**
 * One of the bar's compiled files. They are served as they are, outside the
 * app's module graph: its Tailwind, Fast Refresh and dependency optimizer never
 * see them.
 */
export async function readClientFile(name: string): Promise<Buffer | null> {
	return /^[a-z-]+\.js$/u.test(name)
		? readFile(new URL(name, CLIENT)).catch(() => null)
		: null
}
