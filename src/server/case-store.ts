import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

import {
	createLock,
	hasConflict,
	isMissing,
	parseObject,
	ReviewError,
	readText,
	rewrite,
	stableText,
} from './disk.js'

import {
	type Case,
	type CaseChange,
	CaseFileHeadSchema,
	type CaseFileState,
	CaseSchema,
	type CasesState,
	type NewCase,
	repeatedId,
} from '../case-schema.js'

const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/u
/** What a case someone missed is listed under until the agent finds its place. */
const MISSING_GROUP = 'Missing'
/** The order someone reads the file in: what happens comes first. */
const READING_ORDER = [
	'version',
	'feature',
	'app',
	'cases',
	'id',
	'group',
	'given',
	'then',
	'path',
	'open',
	'kind',
	'covers',
	'status',
	'messages',
	'answered_at',
	'answered_by',
	'last_answer',
	'author',
	'created_by',
	'created_at',
	'text',
]

type RawCase = Record<string, unknown>
type RawFile = RawCase & {
	cases: unknown[]
}

export type CaseStore = ReturnType<typeof createCaseStore>

const segmentsOf = (path: string) =>
	(path.split(/[?#]/u)[0] ?? '').split('/').filter(Boolean)

/** `/orders/:id` is any order. What comes after `?` does not count. */
export function matchesPath(pattern: string, path: string): boolean {
	const wanted = segmentsOf(pattern)
	const actual = segmentsOf(path)

	return (
		wanted.length === actual.length &&
		wanted.every(
			(segment, index) => segment.startsWith(':') || segment === actual[index],
		)
	)
}

const isOnScreen = (
	{ app: owner }: CaseFileState,
	{ path: pattern }: Case,
	app: string,
	path: string,
) => (owner === null || owner === app) && matchesPath(pattern, path)

/** The cases of a screen, marked among the ones of the whole project. */
export function casesStateOf(
	files: CaseFileState[],
	app: string,
	path: string,
): CasesState {
	return {
		files: files.map((file) => ({
			...file,
			cases: file.cases.map((entry) => ({
				...entry,
				on_screen: isOnScreen(file, entry, app, path),
			})),
		})),
	}
}

/** How many wait for an answer on a screen; null in a project without cases. */
export function waitingOn(
	files: CaseFileState[],
	app: string,
	path: string,
): number | null {
	return files.length === 0
		? null
		: files
				.flatMap((file) =>
					file.cases.filter((entry) => isOnScreen(file, entry, app, path)),
				)
				.filter(
					({ kind, status }) => kind === 'decision' && status === 'pending',
				).length
}

function parse(file: string, text: string): RawFile {
	const value = parseObject(file, text)

	if (!Array.isArray(value.cases)) {
		throw new ReviewError(409, `${file} has no list of cases.`)
	}

	return value as RawFile
}

/** Never one that cannot be read: it stays as its owner left it. */
function isUntidy(file: string, text: string): boolean {
	try {
		return caseFileText(parse(file, text)) !== text
	} catch {
		return false
	}
}

const idOf = (entry: unknown) => {
	const id = (entry as RawCase | null)?.id

	return typeof id === 'string' ? id : null
}

/** Each answer on lines of its own, whoever wrote the file. */
export const caseFileText = (raw: object) => stableText(raw, READING_ORDER)

/** The file as the bar shows it, and the answers whose text changed since. */
function readFileState(file: string, text: string) {
	const problems: string[] = []
	const cases: Case[] = []
	const stale: string[] = []
	const report = (
		what: string,
		issue:
			| {
					message: string
					path: PropertyKey[]
			  }
			| undefined,
	) =>
		problems.push(
			`${file}: could not read ${what}. ${issue?.path.join('.') || 'record'}: ${issue?.message ?? 'invalid'}`,
		)
	const state: CaseFileState = {
		app: null,
		cases,
		conflict: hasConflict(text),
		feature: file.replace(/\.json$/u, ''),
		file,
		problems,
	}

	try {
		const raw = parse(file, text)
		const head = CaseFileHeadSchema.safeParse(raw)

		if (head.success) {
			state.app = head.data.app ?? null
			state.feature = head.data.feature
		} else {
			report('the head', head.error.issues[0])
		}

		for (const [index, entry] of raw.cases.entries()) {
			const parsed = CaseSchema.safeParse(entry)
			const id = idOf(entry)

			if (!parsed.success) {
				report(id ?? `case ${index + 1}`, parsed.error.issues[0])
			} else if (cases.some((other) => other.id === id)) {
				report(parsed.data.id, {
					message: repeatedId(parsed.data.id),
					path: [
						'id',
					],
				})
			} else {
				cases.push(parsed.data)

				if (parsed.data.status !== ((entry as RawCase).status ?? 'pending')) {
					stale.push(parsed.data.id)
				}
			}
		}
	} catch (error) {
		problems.push(error instanceof Error ? error.message : String(error))
	}

	return {
		stale,
		state,
	}
}

/**
 * The cases on disk, a file per feature. Answers are written with the same care
 * as the marks: one writer at a time, the file read again before each write,
 * only one case changed, and the file replaced in one step.
 */
export function createCaseStore(
	directory: string,
	{
		now = () => new Date(),
		person = async () => 'Someone',
	}: {
		now?: () => Date
		person?: () => Promise<string>
	} = {},
) {
	const locked = createLock(directory)
	/** Files already checked, by name. */
	const parsed = new Map<
		string,
		{
			state: CaseFileState
			text: string
		}
	>()

	async function fileNames(): Promise<string[]> {
		try {
			return (await readdir(directory))
				.filter((name) => FILE_NAME.test(name))
				.sort()
		} catch (error) {
			if (isMissing(error)) {
				return []
			}

			throw error
		}
	}

	function change<T>(file: string, work: (raw: RawFile) => T): Promise<T> {
		if (!FILE_NAME.test(file)) {
			throw new ReviewError(400, 'Invalid file.')
		}

		return locked(() =>
			rewrite(
				join(directory, file),
				'This file of cases no longer exists.',
				(before) => {
					const raw = parse(file, before)
					const result = work(raw)

					return {
						result,
						text: caseFileText(raw),
					}
				},
			),
		)
	}

	function find(raw: RawFile, id: string) {
		const index = raw.cases.findIndex((entry) => idOf(entry) === id)

		if (index < 0) {
			throw new ReviewError(404, 'This case was deleted.')
		}

		const record = CaseSchema.safeParse(raw.cases[index])

		if (!record.success) {
			throw new ReviewError(409, `The record of ${id} has an error.`)
		}

		return {
			entry: record.data,
			index,
			raw: raw.cases[index] as RawCase,
		}
	}

	/**
	 * Writes down that an answer lost its text, so that whoever reads the file
	 * without the schema sees it too.
	 */
	function reopen(file: string, ids: string[]) {
		return change(file, (raw) => {
			for (const id of ids) {
				const { entry, raw: record } = find(raw, id)
				record.status = entry.status
				record.answered_at = entry.answered_at
			}
		})
	}

	async function readOne(file: string): Promise<CaseFileState | null> {
		const text = await readText(join(directory, file))

		if (text === null) {
			return null
		}

		const known = parsed.get(file)

		if (known?.text === text) {
			return known.state
		}

		const { stale, state } = readFileState(file, text)
		parsed.set(file, {
			state,
			text,
		})

		if (stale.length > 0) {
			// A file that cannot be written is still read right.
			await reopen(file, stale).catch(() => null)
		}

		return state
	}

	return {
		async add(file: string, { path, text }: NewCase): Promise<Case> {
			const by = await person()

			return change(file, (raw) => {
				const cases = raw.cases.flatMap((entry) => {
					const record = CaseSchema.safeParse(entry)

					return record.success
						? [
								record.data,
							]
						: []
				})
				const last = Math.max(
					0,
					...raw.cases.map((entry) =>
						Number(/^missing-(\d+)$/u.exec(idOf(entry) ?? '')?.[1] ?? 0),
					),
				)
				const at = now().toISOString()
				const words = {
					given: text,
					then: '',
				}
				const entry = {
					...words,
					answered_at: at,
					author: 'person',
					group: MISSING_GROUP,
					id: `missing-${last + 1}`,
					kind: 'decision',
					last_answer: {
						...words,
						answered_at: at,
						answered_by: by,
						status: 'wrong',
					},
					messages: [],
					// The screen as the other cases of the file write it, with its parameters.
					path: (
						cases.find((other) => matchesPath(other.path, path)) ??
						cases[0] ?? {
							path,
						}
					).path,
					status: 'wrong',
				}
				raw.cases.push(entry)

				return CaseSchema.parse(entry)
			})
		},

		async answer(file: string, id: string, answer: CaseChange): Promise<Case> {
			const by = await person()

			return change(file, (raw) => {
				const { entry, index, raw: record } = find(raw, id)

				if (entry.kind === 'default') {
					throw new ReviewError(409, 'This case takes no answer.')
				}

				if (entry.given !== answer.given || entry.then !== answer.then) {
					throw new ReviewError(
						409,
						'This case changed while you read it. Read it again.',
					)
				}

				const at = now().toISOString()
				const next = {
					...record,
					answered_at: at,
					last_answer: {
						answered_at: at,
						answered_by: by,
						given: entry.given,
						status: answer.answer,
						then: entry.then,
					},
					messages:
						answer.answer === 'wrong'
							? [
									...entry.messages,
									{
										author: 'person',
										created_at: at,
										created_by: by,
										text: answer.comment,
									},
								]
							: entry.messages,
					status: answer.answer,
				}
				raw.cases[index] = next

				return CaseSchema.parse(next)
			})
		},

		async read(): Promise<CaseFileState[]> {
			const states = await Promise.all((await fileNames()).map(readOne))

			return states.filter((state) => state !== null)
		},

		/** Only a case someone added and nobody has written yet. */
		async remove(file: string, id: string): Promise<void> {
			await change(file, (raw) => {
				const { entry, index } = find(raw, id)

				if (entry.author !== 'person' || entry.then !== '') {
					throw new ReviewError(409, 'Only a case you added can be deleted.')
				}

				raw.cases.splice(index, 1)
			})
		},

		/**
		 * Puts each value on its line in what the agent wrote: two people who answer
		 * different cases then change different lines.
		 */
		async settle(): Promise<void> {
			for (const file of await fileNames()) {
				const text = await readText(join(directory, file))

				if (text !== null && isUntidy(file, text)) {
					await change(file, () => undefined)
				}
			}
		},
	}
}
