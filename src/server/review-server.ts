import { mkdir, watch } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'

import { createCaseStore } from './case-store.js'
import { readClientFile } from './client-file.js'
import type { ReactReviewerOptions } from './gate.js'
import { createPerson } from './person.js'
import { createReviewRoutes } from './routes.js'
import { createReviewStore } from './store.js'

/** A merge writes file after file: they are settled once it is quiet. */
const QUIET_MS = 1500
/** Follows a folder: another app or the agent that resolves also write to it. */
async function follow(
	directory: string,
	{ onChange, onQuiet, signal }: Following,
) {
	let timer: ReturnType<typeof setTimeout> | undefined
	let quiet: ReturnType<typeof setTimeout> | undefined

	try {
		for await (const { filename } of watch(directory, {
			persistent: false,
			recursive: true,
			signal,
		})) {
			if (filename?.endsWith('.tmp') || filename?.endsWith('.lock')) {
				continue
			}

			clearTimeout(timer)
			timer = setTimeout(() => onChange?.(), 80)
			clearTimeout(quiet)
			quiet = setTimeout(onQuiet, QUIET_MS)
		}
	} catch {
		clearTimeout(timer)
		clearTimeout(quiet)
	}
}

type Following = {
	/** Tells the page. Without it, the bar reads again when the window gets the focus back. */
	onChange?: () => void
	onQuiet: () => void
	signal?: AbortSignal
}

/** The folder of the records and the routes over it, for any dev server. */
export async function openReview(
	root: string,
	options: ReactReviewerOptions & {
		/** The path of a module's file, by the address the browser has it under. */
		fileOf: (address: string) => Promise<string | null>
	} & Omit<Following, 'onQuiet'>,
	workspace: string,
) {
	const directory = resolve(
		root,
		options.directory ?? join(workspace, '.review'),
	)
	await mkdir(directory, {
		recursive: true,
	})
	const person = createPerson(directory)
	const caseDirectory = options.cases
		? resolve(root, options.cases)
		: join(directory, 'cases')
	const store = createReviewStore(directory, {
		person,
	})
	const cases = createCaseStore(caseDirectory, {
		person,
	})
	const settle = () => {
		for (const { settle: work } of [
			store,
			cases,
		]) {
			// What cannot be written now is tried again with the next change.
			void work().catch(() => null)
		}
	}
	const folders = [
		directory,
	]

	if (relative(directory, caseDirectory).startsWith('..')) {
		await mkdir(caseDirectory, {
			recursive: true,
		})
		folders.push(caseDirectory)
	}

	settle()

	for (const folder of folders) {
		void follow(folder, {
			onChange: options.onChange,
			onQuiet: settle,
			signal: options.signal,
		})
	}

	return createReviewRoutes({
		cases,
		clientFile: readClientFile,
		sourceFile: async (address) => {
			const file = await options.fileOf(address)

			return file && relative(workspace, file)
		},
		store,
	})
}
