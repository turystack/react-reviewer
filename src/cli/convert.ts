import {
	copyFile,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rename,
	rm,
	stat,
	writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { hasCwebp, toWebp } from './images.js'

import type { Mark } from '../schema.js'
import { caseFileText } from '../server/case-store.js'
import { createLock, parseObject, ReviewError } from '../server/disk.js'
import {
	createRoundReader,
	IMAGE_FILE,
	isRoundName,
	LIST_FILE,
	listedMarks,
	type RawRecord,
	ROUND_FILE,
	recordText,
} from '../server/rounds.js'

export type ConvertOptions = {
	/** Who made the marks: earlier versions did not write it down. */
	author: string
	directory: string
	dryRun: boolean
	say: (line: string) => void
}

const IGNORE_FILE = '.gitignore'
const IGNORE_ALL = '*\n'
/** Images written at once: enough to be quick, and the computer stays usable. */
const AT_ONCE = 3

type Snapshot = Map<string, string>

/** Every file under a folder, and what changes when someone writes to it. */
async function snapshotOf(directory: string): Promise<Snapshot> {
	const entries = await readdir(directory, {
		recursive: true,
		withFileTypes: true,
	})
	const files: Snapshot = new Map()

	for (const entry of entries) {
		const path = join(entry.parentPath, entry.name)

		if (entry.isFile() && entry.name !== '.lock') {
			const { mtimeMs, size } = await stat(path)
			files.set(relative(directory, path), `${size} ${mtimeMs}`)
		}
	}

	return files
}

async function sizeOf(directory: string): Promise<number> {
	let total = 0

	for (const path of (await snapshotOf(directory)).keys()) {
		total += (await stat(join(directory, path))).size
	}

	return total
}

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

/** Puts a name on what a person did, where there is none. */
function signed(record: RawRecord, author: string): RawRecord {
	const messages = Array.isArray(record.messages) ? record.messages : []
	const answer = record.last_answer as RawRecord | null | undefined

	return {
		...record,
		...(messages.length > 0
			? {
					messages: messages.map((message: RawRecord) =>
						message.author === 'agent'
							? message
							: {
									created_by: author,
									...message,
								},
					),
				}
			: {}),
		...(answer
			? {
					last_answer: {
						answered_by: author,
						...answer,
					},
				}
			: {}),
	}
}

/** The same record, with each image by the name it has now. */
function withImages<T>(value: T, names: Map<string, string>): T {
	const renamed = (item: unknown, key = ''): unknown =>
		typeof item === 'string'
			? [
					'crop',
					'screen',
					'screenshot',
				].includes(key)
				? (names.get(item) ?? item)
				: item
			: Array.isArray(item)
				? item.map((inner) => renamed(inner))
				: item && typeof item === 'object'
					? Object.fromEntries(
							Object.entries(item).map(([name, inner]) => [
								name,
								renamed(inner, name),
							]),
						)
					: item

	return renamed(value) as T
}

/** `001-screen.png` to `001-screen.webp`, unless that one is there too. */
function webpNames(files: string[]): Map<string, string> {
	const names = new Map<string, string>()

	for (const file of files) {
		const next = file.replace(/\.(png|jpe?g)$/u, '.webp')

		if (IMAGE_FILE.test(file) && next !== file && !files.includes(next)) {
			names.set(
				file,
				[
					...names.values(),
				].includes(next)
					? file
					: next,
			)
		}
	}

	return names
}

async function convertRound(
	from: string,
	to: string,
	author: string,
): Promise<Map<string, string>> {
	const round = basename(from)
	const files = await readdir(from)
	const raw = parseObject(
		`${round}/${LIST_FILE}`,
		await readFile(join(from, LIST_FILE), 'utf8'),
	)
	const { marks: _, ...head } = raw
	const names = webpNames(files)
	await writeFile(
		join(to, ROUND_FILE),
		recordText({
			...head,
			round,
			started_by: author,
			version: 2,
		}),
	)

	for (const { id, record } of listedMarks(raw)) {
		// One that has its own file already was changed there since.
		if (!files.includes(`${id}.json`)) {
			await writeFile(
				join(to, `${id}.json`),
				recordText(
					withImages(
						{
							created_by: author,
							...signed(record as RawRecord, author),
							id,
						},
						names,
					),
				),
			)
		}
	}

	const waiting = files.filter(
		(file) => file !== LIST_FILE && file !== ROUND_FILE,
	)
	await Promise.all(
		Array.from(
			{
				length: AT_ONCE,
			},
			async () => {
				for (let file = waiting.shift(); file; file = waiting.shift()) {
					const next = names.get(file) ?? file

					await (next === file ? copyFile : toWebp)(
						join(from, file),
						join(to, next),
					)
				}
			},
		),
	)

	return names
}

/** Reads both folders as the bar does, and refuses the new one if anything is missing in it. */
async function verify(
	before: string,
	after: string,
	images: Map<string, Map<string, string>>,
	author: string,
	say: ConvertOptions['say'],
) {
	const [old, next] = await Promise.all([
		createRoundReader(before)(),
		createRoundReader(after)(),
	])
	const count = {
		images: 0,
		marks: 0,
		messages: 0,
		missing: 0,
		statuses: new Map<string, number>(),
	}
	const fail = (what: string) => {
		throw new ReviewError(500, `The copy is not the same: ${what}.`)
	}

	if (old.length !== next.length) {
		fail(`${next.length} rounds instead of ${old.length}`)
	}

	for (const [index, round] of old.entries()) {
		const copy = next[index]
		const names = images.get(round.round) ?? new Map<string, string>()

		if (
			copy?.round !== round.round ||
			copy.finished_at !== round.finished_at ||
			copy.highest !== round.highest ||
			copy.marks.length !== round.marks.length ||
			copy.problems.length !== round.problems.length
		) {
			fail(round.round)
		}

		for (const [place, mark] of round.marks.entries()) {
			const same = images.has(round.round)
				? withImages(
						{
							created_by: author,
							...signed(mark, author),
						},
						names,
					)
				: mark

			if (!isDeepStrictEqual(copy?.marks[place], same as Mark)) {
				fail(`mark ${mark.number}`)
			}

			for (const name of imagesOf(mark)) {
				const isThere = (folder: string, file: string) =>
					stat(join(folder, round.round, file)).then(
						({ size }) => size > 0,
						() => false,
					)
				const had = await isThere(before, name)

				if (had && !(await isThere(after, names.get(name) ?? name))) {
					fail(`${round.round}/${name}`)
				}

				count.images += had ? 1 : 0
				count.missing += had ? 0 : 1
			}

			count.marks += 1
			count.messages += mark.messages.length
			count.statuses.set(
				mark.status,
				(count.statuses.get(mark.status) ?? 0) + 1,
			)
		}
	}

	const statuses = [
		...count.statuses,
	].map(([status, total]) => `${total} ${status}`)
	say(
		`Checked: ${count.marks} marks in ${old.length} rounds (${statuses.join(', ')}), ${count.messages} messages and ${count.images} screenshots, the same before and after.`,
	)

	if (count.missing > 0) {
		say(`${count.missing} screenshots were not in the folder before either.`)
	}
}

const imagesOf = ({
	previous_resolutions: previous,
	resolution,
	screenshots,
}: Mark) =>
	[
		screenshots.screen,
		screenshots.crop,
		...[
			resolution,
			...previous,
		].flatMap(
			(item) => item?.screens.map(({ screenshot }) => screenshot) ?? [],
		),
	].filter((name) => name !== null)

/**
 * Rewrites the records of earlier versions, one list per round, as a file per
 * mark. The new folder is written next to the old one, compared with it, and
 * only then takes its place; the old one stays, under another name.
 */
export async function convert({
	author,
	directory,
	dryRun,
	say,
}: ConvertOptions): Promise<void> {
	const before = await snapshotOf(directory)
	const entries = await readdir(directory, {
		withFileTypes: true,
	})
	const lists = entries.filter(
		({ name }) => isRoundName(name) && before.has(join(name, LIST_FILE)),
	)

	if (lists.length === 0) {
		say('Nothing to convert: every mark already has its own file.')

		return
	}

	const hasImages = [
		...before.keys(),
	].some((path) => /\.(png|jpe?g)$/u.test(path))

	if (hasImages && !(await hasCwebp())) {
		throw new ReviewError(
			400,
			'It takes `cwebp` to write the screenshots again. Install it (`brew install webp`, `apt install webp`) and run this again.',
		)
	}

	const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/gu, '')
	const target = dryRun
		? await mkdtemp(join(tmpdir(), 'react-reviewer-'))
		: `${directory}-new-${stamp}`

	try {
		await mkdir(target, {
			recursive: true,
		})
		const images = new Map<string, Map<string, string>>()

		for (const entry of entries) {
			const from = join(directory, entry.name)
			const to = join(target, entry.name)

			if (lists.includes(entry)) {
				await mkdir(to)
				images.set(entry.name, await convertRound(from, to, author))
				say(`${entry.name}: converted`)
			} else if (entry.isDirectory()) {
				await copyFolder(from, to, entry.name === 'cases' ? author : null)
			} else if (
				entry.isFile() &&
				entry.name !== '.lock' &&
				!(
					entry.name === IGNORE_FILE &&
					(await readFile(from, 'utf8')) === IGNORE_ALL
				)
			) {
				await copyFile(from, to)
			}
		}

		await verify(directory, target, images, author, say)
		say(
			`${megabytes(await sizeOf(directory))} before, ${megabytes(await sizeOf(target))} after.`,
		)

		if (dryRun) {
			say('Dry run: nothing changed.')

			return
		}

		const old = `${directory}-old-${stamp}`
		await createLock(directory)(async () => {
			if (!isDeepStrictEqual(await snapshotOf(directory), before)) {
				throw new ReviewError(
					409,
					'Someone wrote to the folder meanwhile. Nothing changed: run this again.',
				)
			}

			await rename(directory, old)
			await rename(target, directory).catch(async (error) => {
				await rename(old, directory)
				throw error
			})
		})
		await rm(join(old, '.lock'), {
			force: true,
		})
		// The old folder is only a way back: it does not go to the repository.
		await writeFile(join(old, IGNORE_FILE), IGNORE_ALL)
		say(
			`Done. The records from before are in ${relative(dirname(directory), old)}, ignored by git: delete it when you no longer need it.`,
		)
	} finally {
		await rm(target, {
			force: true,
			recursive: true,
		})
	}
}

/** A folder as it is; in the one of the cases, each file in the order of the bar. */
async function copyFolder(from: string, to: string, author: string | null) {
	await mkdir(to)

	for (const entry of await readdir(from, {
		withFileTypes: true,
	})) {
		const [source, target] = [
			join(from, entry.name),
			join(to, entry.name),
		]

		if (entry.isDirectory()) {
			await copyFolder(source, target, null)
		} else if (author !== null && entry.name.endsWith('.json')) {
			const text = await readFile(source, 'utf8')
			await writeFile(target, casesText(entry.name, text, author))
		} else if (entry.isFile() && entry.name !== '.lock') {
			await copyFile(source, target)
		}
	}
}

/** One that cannot be read goes as it is: the bar says what is wrong with it. */
function casesText(file: string, text: string, author: string): string {
	try {
		const raw = parseObject(file, text)

		return caseFileText({
			...raw,
			cases: (raw.cases as RawRecord[]).map((entry) => signed(entry, author)),
		})
	} catch {
		return text
	}
}
