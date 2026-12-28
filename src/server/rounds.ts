import { readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'

import type { z } from 'zod'

import {
	hasConflict,
	isMissing,
	parseObject,
	readText,
	stableText,
} from './disk.js'

import { type Mark, MarkSchema } from '../schema.js'

/** `rodada`, and nothing after the number, is how earlier versions named a round. */
const ROUND_NAME =
	/^\d{4}-\d{2}-\d{2}-(round|rodada)-\d{1,4}(-[a-z0-9]{1,20})?$/u
const RECORD_FILE = /^[A-Za-z0-9][A-Za-z0-9_-]*\.json$/u
export const IMAGE_FILE = /^[A-Za-z0-9][A-Za-z0-9_-]*\.(png|jpg|jpeg|webp)$/u
export const ROUND_FILE = 'round.json'
/** Earlier versions kept every mark of a round in one list. */
export const LIST_FILE = 'review.json'

/** The order someone reads the files in: what was asked comes first. */
const READING_ORDER = [
	'version',
	'round',
	'started_at',
	'started_by',
	'finished_at',
	'last_number',
	'marks',
	'id',
	'number',
	'status',
	'type',
	'scope',
	'comment',
	'app',
	'url',
	'page_title',
	'author',
	'created_by',
	'created_at',
	'text',
	'mark',
	'scroll',
	'screen',
	'element',
	'components',
	'component_files',
	'screenshots',
	'messages',
	'resolution',
	'previous_resolutions',
	'summary',
	'resolved_at',
]

export type RawRecord = Record<string, unknown>

export type Round = {
	conflicts: string[]
	/** The file of each mark, by its id: one of its own, or the list. */
	files: Map<string, string>
	finished_at: string | null
	/** The highest number ever seen in it, also in what could not be read. */
	highest: number
	/** Kept by an earlier version, all in one file. */
	isList: boolean
	/** Not closed yet, as far as its file can be read. */
	isOpen: boolean
	marks: Mark[]
	problems: string[]
	round: string
	started_by: string | null
	/** Files someone wrote in another order, or with other line breaks. */
	untidy: string[]
}

/** A file of a round, as it was the last time it changed. */
type Reading = {
	marks: Mark[]
	problems: string[]
	raw: RawRecord | null
	text: string
	untidy: boolean
}

export const recordText = (record: object) => stableText(record, READING_ORDER)

export const isRoundName = (name: string) => ROUND_NAME.test(name)

/** `2026-12-22-round-3-k2f9` is the third of its day. */
export const orderOf = (round: string) => Number(round.split('-')[4])

const isRecord = (value: unknown): value is RawRecord =>
	typeof value === 'object' && value !== null && !Array.isArray(value)

/** The marks of a list, each with the id it has in a file of its own. */
export function listedMarks(raw: RawRecord): {
	id: string
	record: unknown
}[] {
	const used = new Set<string>()

	return (Array.isArray(raw.marks) ? raw.marks : []).map((record, index) => {
		const number = isRecord(record) ? record.number : null
		const name =
			typeof number === 'number'
				? String(number).padStart(3, '0')
				: `item-${index + 1}`
		let id = name

		for (let copy = 2; used.has(id); copy += 1) {
			id = `${name}-${copy}`
		}

		used.add(id)

		return {
			id,
			record,
		}
	})
}

export function reasonOf({ issues }: z.ZodError): string {
	const [issue] = issues

	return `${issue?.path.join('.') || 'record'}: ${issue?.message ?? 'invalid'}`
}

/** Numbers written in a text that may not even be JSON. */
const numbersIn = (text: string) =>
	[
		...text.matchAll(/"(?:last_)?number":\s*(\d{1,9})\b/gu),
	].map(([, digits]) => Number(digits))

export async function roundNames(directory: string): Promise<string[]> {
	try {
		const entries = await readdir(directory, {
			withFileTypes: true,
		})

		return entries
			.filter((entry) => entry.isDirectory() && isRoundName(entry.name))
			.map(({ name }) => name)
			.sort((left, right) => {
				const [day, other] = [
					left.slice(0, 10),
					right.slice(0, 10),
				]

				return day === other
					? orderOf(left) - orderOf(right) || (left < right ? -1 : 1)
					: day < other
						? -1
						: 1
			})
	} catch (error) {
		if (isMissing(error)) {
			return []
		}

		throw error
	}
}

function readingOf(path: string, text: string): Reading {
	const reading: Reading = {
		marks: [],
		problems: [],
		raw: null,
		text,
		untidy: false,
	}
	const file = basename(path)

	try {
		reading.raw = parseObject(path, text)
	} catch (error) {
		reading.problems.push((error as Error).message)

		return reading
	}

	reading.untidy = file !== LIST_FILE && recordText(reading.raw) !== text
	const records =
		file === ROUND_FILE
			? []
			: file === LIST_FILE
				? listedMarks(reading.raw)
				: [
						{
							id: basename(file, '.json'),
							record: reading.raw,
						},
					]

	for (const { id, record } of records) {
		const parsed = MarkSchema.safeParse(
			isRecord(record)
				? {
						...record,
						id,
					}
				: record,
		)

		if (parsed.success) {
			reading.marks.push(parsed.data)
		} else {
			reading.problems.push(
				`${path}: could not read mark ${isRecord(record) ? (record.number ?? id) : id}. ${reasonOf(parsed.error)}`,
			)
		}
	}

	return reading
}

/**
 * Reads the rounds of a folder. A file that did not change is not checked
 * again: most marks are settled, and the bar reads often.
 */
export function createRoundReader(directory: string) {
	const known = new Map<string, Reading>()

	async function read(path: string): Promise<Reading | null> {
		const text = await readText(join(directory, path))

		if (text === null) {
			return null
		}

		const before = known.get(path)

		if (before?.text === text) {
			return before
		}

		const reading = readingOf(path, text)
		known.set(path, reading)

		return reading
	}

	async function readRound(round: string): Promise<Round | null> {
		const names = await readdir(join(directory, round)).catch((error) => {
			if (isMissing(error)) {
				return []
			}

			throw error
		})
		const paths = names
			.filter((name) => RECORD_FILE.test(name))
			.sort()
			.map((name) => `${round}/${name}`)
		const readings = new Map<string, Reading>()

		for (const [index, reading] of (
			await Promise.all(paths.map(read))
		).entries()) {
			if (reading) {
				readings.set(paths[index] ?? '', reading)
			}
		}

		if (readings.size === 0) {
			return null
		}

		const list = readings.get(`${round}/${LIST_FILE}`)
		const head = readings.get(`${round}/${ROUND_FILE}`)?.raw ?? list?.raw
		const files = new Map<string, string>()
		const marks = new Map<string, Mark>()

		// A mark that already has its own file is not the one in the list anymore.
		for (const [path, reading] of [
			...readings,
		].sort(
			([left], [right]) =>
				Number(right.endsWith(`/${LIST_FILE}`)) -
				Number(left.endsWith(`/${LIST_FILE}`)),
		)) {
			for (const mark of reading.marks) {
				files.set(mark.id, path)
				marks.set(mark.id, mark)
			}
		}

		const textOf = (key: string) => {
			const value = head?.[key]

			return typeof value === 'string' ? value : null
		}

		return {
			conflicts: [
				...readings,
			]
				.filter(([, { text }]) => hasConflict(text))
				.map(([path]) => path),
			files,
			finished_at: textOf('finished_at'),
			highest: Math.max(
				0,
				...[
					...readings.values(),
				].flatMap(({ text }) => numbersIn(text)),
			),
			isList: !readings.has(`${round}/${ROUND_FILE}`) && list !== undefined,
			isOpen: Boolean(head) && textOf('finished_at') === null,
			marks: [
				...marks.values(),
			].sort(
				(left, right) =>
					left.number - right.number || (left.id < right.id ? -1 : 1),
			),
			problems: [
				...readings.values(),
			].flatMap(({ problems }) => problems),
			round,
			started_by: textOf('started_by'),
			untidy: [
				...readings,
			]
				.filter(([, { untidy }]) => untidy)
				.map(([path]) => path),
		}
	}

	/** Every round, the oldest first. A folder with no record in it is not one. */
	return async (): Promise<Round[]> =>
		(await Promise.all((await roundNames(directory)).map(readRound))).filter(
			(round) => round !== null,
		)
}
