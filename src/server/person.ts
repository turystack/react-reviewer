import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const FRESH_MS = 30_000
const NOBODY = 'Someone'

/** Never an e-mail, not even when it was written as the name. */
export function personFrom(output: string): string {
	const name = output.trim().split('\n')[0]?.trim().slice(0, 80) ?? ''

	return name === '' || name.includes('@') ? NOBODY : name
}

/** Who is using this computer, by the name in the git of the project. */
export function createPerson(directory: string): () => Promise<string> {
	let known: Promise<string> | null = null
	let readAt = 0

	return () => {
		if (!known || Date.now() - readAt > FRESH_MS) {
			readAt = Date.now()
			known = run(
				'git',
				[
					'config',
					'user.name',
				],
				{
					cwd: directory,
				},
			).then(
				({ stdout }) => personFrom(stdout),
				() => NOBODY,
			)
		}

		return known
	}
}
