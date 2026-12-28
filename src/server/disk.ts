import { randomUUID } from 'node:crypto'
import {
	mkdir,
	open,
	readFile,
	rename,
	rm,
	stat,
	writeFile,
} from 'node:fs/promises'
import { join } from 'node:path'

const LOCK_STALE_MS = 10_000
const LOCK_WAIT_MS = 15_000

/** A refusal, with a text the bar shows to whoever is using it. */
export class ReviewError extends Error {
	readonly status: number

	constructor(status: number, message: string) {
		super(message)
		this.name = 'ReviewError'
		this.status = status
	}
}

const pause = (ms: number) =>
	new Promise((resolve) => {
		setTimeout(resolve, ms)
	})

export function isMissing(error: unknown): boolean {
	return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

/**
 * The text of a file, always the same for the same content: the keys someone
 * reads first come first, the others by name, and each value has its own line.
 * Two people who change different things then change different lines.
 */
export function stableText(value: object, order: string[]): string {
	const position = (key: string) => {
		const index = order.indexOf(key)

		return index < 0 ? order.length : index
	}
	const sorted = (item: unknown): unknown =>
		Array.isArray(item)
			? item.map(sorted)
			: item && typeof item === 'object'
				? Object.fromEntries(
						Object.entries(item)
							.sort(
								([left], [right]) =>
									position(left) - position(right) || (left < right ? -1 : 1),
							)
							.map(([key, inner]) => [
								key,
								sorted(inner),
							]),
					)
				: item

	return `${JSON.stringify(sorted(value), null, 2)}\n`
}

/** Git leaves these lines in a file two people changed in the same place. */
export const hasConflict = (text: string) =>
	/^<{7} /mu.test(text) && /^>{7} /mu.test(text)

/** The object in a file, or a refusal that names the file and says why. */
export function parseObject(
	file: string,
	text: string,
): Record<string, unknown> {
	if (hasConflict(text)) {
		throw new ReviewError(
			409,
			`${file} has a merge conflict. What is in it comes back once it is solved.`,
		)
	}

	let value: unknown

	try {
		value = JSON.parse(text)
	} catch (error) {
		throw new ReviewError(
			409,
			`${file} is not valid JSON: ${(error as Error).message}`,
		)
	}

	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		throw new ReviewError(409, `${file} is not a JSON object.`)
	}

	return value as Record<string, unknown>
}

/** The file's text, or null when it is not there. */
export async function readText(path: string): Promise<string | null> {
	return readFile(path, 'utf8').catch((error) => {
		if (isMissing(error)) {
			return null
		}

		throw error
	})
}

export async function writeAtomic(path: string, content: Buffer | string) {
	const temporary = `${path}.${randomUUID()}.tmp`

	try {
		await writeFile(temporary, content, {
			flag: 'wx',
		})
		await rename(temporary, path)
	} catch (error) {
		await rm(temporary, {
			force: true,
		})
		throw error
	}
}

/**
 * The agent edits the files without taking the lock. When the text changed
 * between the read and the swap, the change is made again on top of the new
 * text. A change that returns the same text writes nothing.
 */
export async function rewrite<T>(
	path: string,
	gone: string,
	change: (before: string) => {
		result: T
		text: string
	},
): Promise<T> {
	for (let attempt = 0; attempt < 8; attempt += 1) {
		const before = await readText(path)

		if (before === null) {
			throw new ReviewError(404, gone)
		}

		const { result, text } = change(before)

		if (text === before) {
			return result
		}

		if ((await readText(path)) === before) {
			await writeAtomic(path, text)

			return result
		}
	}

	throw new ReviewError(
		409,
		'The file is changing right now. Try saving again.',
	)
}

/**
 * One writer at a time in a folder: more than one dev server and more than one
 * tab write to the same files.
 */
export function createLock(directory: string) {
	const lockPath = join(directory, '.lock')

	return async function locked<T>(work: () => Promise<T>): Promise<T> {
		await mkdir(directory, {
			recursive: true,
		})
		const token = randomUUID()
		const deadline = Date.now() + LOCK_WAIT_MS

		for (;;) {
			try {
				const handle = await open(lockPath, 'wx')
				await handle.writeFile(token)
				await handle.close()
				break
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
					throw error
				}

				// Whoever held the lock may have crashed: after a while it means nothing.
				const age = await stat(lockPath).then(
					(info) => Date.now() - info.mtimeMs,
					() => 0,
				)

				if (age > LOCK_STALE_MS) {
					await rm(lockPath, {
						force: true,
					})
				} else if (Date.now() > deadline) {
					throw new ReviewError(
						503,
						'Another write is taking too long. Try saving again.',
					)
				}

				await pause(15 + Math.random() * 25)
			}
		}

		try {
			return await work()
		} finally {
			const owner = await readFile(lockPath, 'utf8').catch(() => null)

			if (owner === token) {
				await rm(lockPath, {
					force: true,
				})
			}
		}
	}
}
