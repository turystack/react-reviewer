import { execFile } from 'node:child_process'
import { open } from 'node:fs/promises'
import { promisify } from 'node:util'

const run = promisify(execFile)
/** As the bar saves them. */
const WIDTH = 1728
const QUALITY = 80

export const hasCwebp = () =>
	run('cwebp', [
		'-version',
	]).then(
		() => true,
		() => false,
	)

/** The width a PNG says it has, in its first bytes; null in another format. */
async function pngWidthOf(path: string): Promise<number | null> {
	const file = await open(path)

	try {
		const { buffer } = await file.read(Buffer.alloc(24), 0, 24, 0)

		return buffer.toString('latin1', 1, 4) === 'PNG'
			? buffer.readUInt32BE(16)
			: null
	} finally {
		await file.close()
	}
}

/** Writes an image again as the bar would have saved it. */
export async function toWebp(from: string, to: string): Promise<void> {
	const width = await pngWidthOf(from)

	await run('cwebp', [
		'-quiet',
		'-q',
		String(QUALITY),
		...(width !== null && width > WIDTH
			? [
					'-resize',
					String(WIDTH),
					'0',
				]
			: []),
		from,
		'-o',
		to,
	])
}
