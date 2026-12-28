import { readdir, stat, unlink } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

import { ReviewError } from '../server/disk.js'
import { createRoundReader, IMAGE_FILE } from '../server/rounds.js'

export type DropOptions = {
	/** The folder of the round. */
	directory: string
	dryRun: boolean
	say: (line: string) => void
}

/**
 * Deletes the screenshots of a round where everything was approved. The records
 * stay as they are: what was asked, said and done can still be read.
 */
export async function dropScreenshots({
	directory,
	dryRun,
	say,
}: DropOptions): Promise<void> {
	const name = basename(directory)
	const round = (await createRoundReader(dirname(directory))()).find(
		(item) => item.round === name,
	)

	if (!round) {
		throw new ReviewError(404, `${directory} is not the folder of a round.`)
	}

	if (round.problems.length > 0) {
		throw new ReviewError(409, round.problems.join('\n'))
	}

	const waiting = round.marks.filter(({ status }) => status !== 'approved')

	if (round.isOpen || waiting.length > 0) {
		throw new ReviewError(
			409,
			round.isOpen
				? 'This round is not closed yet. Nothing was deleted.'
				: `Not approved yet: ${waiting.map(({ number }) => number).join(', ')}. Nothing was deleted.`,
		)
	}

	const images = (await readdir(directory)).filter((file) =>
		IMAGE_FILE.test(file),
	)
	let total = 0

	for (const file of images) {
		const path = join(directory, file)
		const { size } = await stat(path)
		total += size

		if (!dryRun) {
			await unlink(path)
		}

		say(`${dryRun ? 'Would delete' : 'Deleted'} ${name}/${file}`)
	}

	say(
		`${images.length} screenshots, ${(total / 1024 / 1024).toFixed(1)} MB. ${dryRun ? 'Dry run: nothing changed.' : `The records of the ${round.marks.length} marks stay.`}`,
	)
}
