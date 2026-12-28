import { randomUUID } from 'node:crypto'
import { mkdir, readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'

import {
	createLock,
	isMissing,
	parseObject,
	ReviewError,
	readText,
	rewrite,
	writeAtomic,
} from './disk.js'
import { repeatedNumbers } from './numbers.js'
import {
	createRoundReader,
	IMAGE_FILE,
	isRoundName,
	LIST_FILE,
	listedMarks,
	orderOf,
	type RawRecord,
	ROUND_FILE,
	type Round,
	recordText,
} from './rounds.js'

import {
	type Mark,
	type MarkChange,
	MarkIdSchema,
	MarkSchema,
	type NewMark,
	type ReviewState,
} from '../schema.js'

export type Screenshot = {
	content: Buffer
	type: 'png' | 'webp'
}

export type NewScreenshots = {
	crop: Screenshot | null
	screen: Screenshot | null
}

export type ReviewStore = ReturnType<typeof createReviewStore>

const GONE = 'This mark was deleted.'

function localDay(date: Date): string {
	return [
		date.getFullYear(),
		String(date.getMonth() + 1).padStart(2, '0'),
		String(date.getDate()).padStart(2, '0'),
	].join('-')
}

/** Two people never get the same one, with no server between them. */
const unique = () => randomUUID().slice(0, 4)

const idAt = (date: Date) =>
	`${date.toISOString().slice(0, 19).replace(/[-:]/gu, '').replace('T', '-')}-${unique()}`

/**
 * The rounds on disk, a file per mark. More than one dev server, more than one
 * tab and the agent that resolves all write to them: each write takes the lock,
 * reads the file again, changes only its own mark and replaces the file in one
 * step. A round belongs to who started it, so two people never write to the
 * same `round.json`.
 */
export function createReviewStore(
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
	const readRounds = createRoundReader(directory)

	/** One without a name is from before rounds had an owner, all of one computer. */
	const isOpenFor = (me: string, { isOpen, started_by }: Round) =>
		isOpen && (started_by === null || started_by === me)

	/** Changes one mark where it is written; null deletes it. */
	async function rewriteMark(
		round: string,
		id: string,
		change: (mark: Mark) => Mark | null,
	): Promise<Mark> {
		if (!isRoundName(round) || !MarkIdSchema.safeParse(id).success) {
			throw new ReviewError(400, 'Invalid mark.')
		}

		const own = `${round}/${id}.json`
		const file =
			(await readText(join(directory, own))) === null
				? `${round}/${LIST_FILE}`
				: own
		const parse = (record: unknown) => {
			const parsed = MarkSchema.safeParse({
				...(record as RawRecord),
				id,
			})

			if (!parsed.success) {
				throw new ReviewError(
					409,
					`The record of this mark has an error: ${file}`,
				)
			}

			return parsed.data
		}

		if (file === own) {
			let deleted = false
			const mark = await rewrite(join(directory, own), GONE, (before) => {
				const current = parse(parseObject(own, before))
				const next = change(current)
				deleted = next === null

				return {
					result: next ?? current,
					text: next ? recordText(next) : before,
				}
			})

			if (deleted) {
				await unlink(join(directory, own))
			}

			return mark
		}

		return rewrite(join(directory, file), GONE, (before) => {
			const raw = parseObject(file, before)
			const index = listedMarks(raw).findIndex((listed) => listed.id === id)

			if (index < 0) {
				throw new ReviewError(404, GONE)
			}

			const marks = raw.marks as unknown[]
			const current = parse(marks[index])
			const next = change(current)

			if (next) {
				const { id: _, ...record } = next
				marks[index] = record
			} else {
				marks.splice(index, 1)
			}

			return {
				result: next ?? current,
				text: recordText(raw),
			}
		})
	}

	const rewriteHead = (
		{ isList, round }: Pick<Round, 'isList' | 'round'>,
		change: (raw: RawRecord) => void,
	) => {
		const file = `${round}/${isList ? LIST_FILE : ROUND_FILE}`

		return rewrite(
			join(directory, file),
			'This round no longer exists.',
			(before) => {
				const raw = parseObject(file, before)
				change(raw)

				return {
					result: undefined,
					text: recordText(raw),
				}
			},
		)
	}

	const highestIn = (rounds: Round[]) =>
		Math.max(0, ...rounds.map(({ highest }) => highest))

	/** Marks whose number another one has too, and the one each will have. */
	function repeatedIn(rounds: Round[]) {
		// With a file that cannot be read, the next free number is not known yet.
		if (rounds.some(({ problems }) => problems.length > 0)) {
			return []
		}

		const marks = rounds.flatMap(({ files, marks: all, round }) =>
			all.map(({ created_at, id, number }) => ({
				created_at,
				id,
				isListed: files.get(id)?.endsWith(`/${LIST_FILE}`) ?? false,
				number,
				round,
			})),
		)

		// In a list the number is also the id: it stays.
		return repeatedNumbers(
			marks.filter(({ isListed }) => !isListed),
			marks.filter(({ isListed }) => isListed).map(({ number }) => number),
			highestIn(rounds),
		)
	}

	async function settleNumbers(rounds: Round[]) {
		const repeated = repeatedIn(rounds)

		for (const { mark, number } of repeated) {
			await rewriteMark(mark.round, mark.id, (current) => ({
				...current,
				number,
			}))
		}

		return highestIn(rounds) + repeated.length
	}

	async function openRound(rounds: Round[], me: string): Promise<string> {
		const open = rounds.findLast(
			(round) => !round.isList && isOpenFor(me, round),
		)

		if (open) {
			return open.round
		}

		const day = localDay(now())
		const today = rounds
			.filter(({ round }) => round.startsWith(day))
			.map(({ round }) => orderOf(round))
		const round = `${day}-round-${Math.max(0, ...today) + 1}-${unique()}`

		await mkdir(join(directory, round), {
			recursive: true,
		})
		await writeAtomic(
			join(directory, round, ROUND_FILE),
			recordText({
				finished_at: null,
				round,
				started_at: now().toISOString(),
				started_by: me,
				version: 2,
			}),
		)

		return round
	}

	return {
		async change(round: string, id: string, change: MarkChange): Promise<Mark> {
			const by = await person()

			return locked(() =>
				rewriteMark(round, id, (mark) =>
					applyChange(mark, change, {
						created_at: now().toISOString(),
						created_by: by,
					}),
				),
			)
		},

		async create(
			mark: NewMark,
			screenshots: NewScreenshots,
		): Promise<{
			mark: Mark
			round: string
		}> {
			const me = await person()

			return locked(async () => {
				const rounds = await readRounds()
				const number = (await settleNumbers(rounds)) + 1
				const round = await openRound(rounds, me)
				const at = now()
				const id = idAt(at)
				const nameOf = (kind: keyof NewScreenshots) => {
					const image = screenshots[kind]

					return image && `${id}-${kind}.${image.type}`
				}
				const saved: Mark = {
					...mark,
					created_at: at.toISOString(),
					created_by: me,
					id,
					messages: [],
					number,
					previous_resolutions: [],
					resolution: null,
					screenshots: {
						crop: nameOf('crop'),
						screen: nameOf('screen'),
					},
					status: 'open',
				}

				// Screenshots go first: a record never points to a file that is not there.
				for (const kind of [
					'screen',
					'crop',
				] as const) {
					const name = saved.screenshots[kind]
					const image = screenshots[kind]

					if (name && image) {
						await writeAtomic(join(directory, round, name), image.content)
					}
				}

				await writeAtomic(
					join(directory, round, `${id}.json`),
					recordText(saved),
				)

				return {
					mark: saved,
					round,
				}
			})
		},

		/** Closes what this person has open. Someone else's round is theirs to close. */
		async finish(): Promise<{
			marks: number
		}> {
			const me = await person()

			return locked(async () => {
				const open = (await readRounds()).filter((round) =>
					isOpenFor(me, round),
				)

				if (open.length === 0) {
					throw new ReviewError(409, 'This round is already closed.')
				}

				for (const round of open) {
					await rewriteHead(round, (raw) => {
						raw.finished_at = now().toISOString()
					})
				}

				return {
					marks: open.reduce((total, { marks }) => total + marks.length, 0),
				}
			})
		},

		async read(): Promise<ReviewState> {
			const [me, rounds] = await Promise.all([
				person(),
				readRounds(),
			])

			return {
				rounds: rounds.map((round) => ({
					conflicts: round.conflicts,
					finished_at: round.finished_at,
					marks: round.marks,
					mine: isOpenFor(me, round),
					problems: round.problems,
					round: round.round,
				})),
			}
		},

		async remove(round: string, id: string): Promise<void> {
			await locked(async () => {
				const rounds = await readRounds()
				const { number, screenshots } = await rewriteMark(round, id, () => null)
				const owner = rounds.find((item) => item.round === round)

				// The last number leaves a trace, or the next mark would get it again.
				if (owner && !owner.isList && number === highestIn(rounds)) {
					await rewriteHead(owner, (raw) => {
						raw.last_number = number
					})
				}

				for (const name of [
					screenshots.screen,
					screenshots.crop,
				]) {
					if (name) {
						await unlink(join(directory, round, name)).catch((error) => {
							if (!isMissing(error)) {
								throw error
							}
						})
					}
				}
			})
		},

		async screenshot(round: string, name: string): Promise<Buffer> {
			if (!isRoundName(round) || !IMAGE_FILE.test(name)) {
				throw new ReviewError(400, 'Invalid file.')
			}

			return readFile(join(directory, round, name)).catch((error) => {
				if (isMissing(error)) {
					throw new ReviewError(404, 'This screenshot is not in the folder.')
				}

				throw error
			})
		},

		/**
		 * What a merge, or an agent, leaves for later: another number for the marks
		 * that repeat one, and each value back on its line, where the next merge
		 * expects it.
		 */
		async settle(): Promise<void> {
			const isSettled = (rounds: Round[]) =>
				repeatedIn(rounds).length === 0 &&
				rounds.every(({ untidy }) => untidy.length === 0)

			if (isSettled(await readRounds())) {
				return
			}

			await locked(async () => {
				const rounds = await readRounds()

				for (const file of rounds.flatMap(({ untidy }) => untidy)) {
					await rewrite(join(directory, file), GONE, (before) => ({
						result: undefined,
						text: recordText(parseObject(file, before)),
					}))
				}

				await settleNumbers(rounds)
			})
		},
	}
}

/** The life of a mark: open, resolved by the agent, approved or reopened. */
function applyChange(
	mark: Mark,
	change: MarkChange,
	by: {
		created_at: string
		created_by: string
	},
): Mark {
	const said = (text: string) => [
		...mark.messages,
		{
			author: 'owner' as const,
			...by,
			text,
		},
	]

	switch (change.action) {
		case 'edit':
			return {
				...mark,
				comment: change.comment,
				scope: change.scope,
			}
		case 'approve':
			if (mark.status !== 'resolved') {
				throw new ReviewError(409, 'Only a resolved mark can be approved.')
			}

			return {
				...mark,
				status: 'approved',
			}
		case 'reopen':
			if (mark.status !== 'resolved' && mark.status !== 'approved') {
				throw new ReviewError(409, 'This mark is already open.')
			}

			return {
				...mark,
				messages: said(change.comment),
				previous_resolutions: mark.resolution
					? [
							...mark.previous_resolutions,
							mark.resolution,
						]
					: mark.previous_resolutions,
				resolution: null,
				status: 'reopened',
			}
		case 'reply':
			return {
				...mark,
				messages: said(change.comment),
			}
	}
}
