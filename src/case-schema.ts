import { z } from 'zod'

/**
 * The format of `.review/cases/<feature>.json`: what a screen does, one short
 * sentence per situation, for a person to answer before the tests are written.
 * An agent writes it; the bar writes the answers in the same file. Extra keys
 * are kept. `then` is always text: awaiting a case is safe.
 */

const TextSchema = z.string().trim().min(1).max(1000)

/** A screen of the app, or a whole address when the case lives in another one. */
function isAddress(value: string): boolean {
	return value.startsWith('/')
		? !/^\/[/\\]/u.test(value)
		: /^https?:\/\//u.test(value) && URL.canParse(value)
}

const AnswerSchema = z.enum([
	'right',
	'wrong',
])

export const CaseMessageSchema = z.looseObject({
	author: z.enum([
		'agent',
		'person',
	]),
	created_at: z.string().optional(),
	/** The person's name in git. */
	created_by: z.string().min(1).max(80).optional(),
	text: z.string().min(1).max(10_000),
})

export const CaseSchema = z
	.looseObject({
		answered_at: z.string().nullable().default(null),
		/** `person` in a case someone missed and added on the bar. */
		author: z
			.enum([
				'agent',
				'person',
			])
			.default('agent'),
		/** Ids of the documentation the case comes from. */
		covers: z.array(z.string().max(200)).max(50).default([]),
		given: TextSchema,
		/** The action or part of the screen it is listed under. */
		group: z.string().trim().min(1).max(200),
		/** Stable: it is how an answer finds its case. */
		id: z
			.string()
			.max(120)
			.regex(
				/^[A-Za-z0-9][A-Za-z0-9._-]*$/u,
				'Use letters, numbers, - . and _',
			),
		/** `default` is a rule every screen follows: shown, never asked. */
		kind: z.enum([
			'decision',
			'default',
		]),
		/** The last answer and the text it was given to. Written by the bar. */
		last_answer: z
			.looseObject({
				answered_at: z.string(),
				answered_by: z.string().min(1).max(80).optional(),
				given: z.string(),
				status: AnswerSchema,
				then: z.string(),
			})
			.nullable()
			.default(null),
		messages: z.array(CaseMessageSchema).default([]),
		/** Where the screen is in this situation. */
		open: z
			.string()
			.max(4000)
			.refine(isAddress, 'Use a path that starts with / or an http address')
			.nullish(),
		/** The screen it belongs to: `/orders/:id` stands for any order. */
		path: z.string().max(4000).startsWith('/'),
		status: z
			.enum([
				'pending',
				...AnswerSchema.options,
			])
			.default('pending'),
		then: z.string().trim().max(1000),
	})
	.refine(({ author, then }) => then !== '' || author === 'person', {
		error: 'Say what happens',
		path: [
			'then',
		],
	})
	.transform((entry) => {
		const { last_answer: answered, given, status, then } = entry

		// An answer is worth the text it was given to: another text asks again.
		return status !== 'pending' &&
			answered &&
			(answered.given !== given || answered.then !== then)
			? {
					...entry,
					answered_at: null,
					status: 'pending' as const,
				}
			: entry
	})

export const CaseFileHeadSchema = z.looseObject({
	/** The app of the screens. Without it, the cases go for any app. */
	app: z.string().min(1).max(80).optional(),
	feature: z.string().trim().min(1).max(200),
	version: z.literal(1),
})

export const CaseFileSchema = z
	.looseObject({
		...CaseFileHeadSchema.shape,
		cases: z.array(CaseSchema),
	})
	.superRefine(({ cases }, context) => {
		const seen = new Set<string>()

		for (const [index, { id }] of cases.entries()) {
			if (seen.has(id)) {
				context.addIssue({
					code: 'custom',
					message: repeatedId(id),
					path: [
						'cases',
						index,
						'id',
					],
				})
			}

			seen.add(id)
		}
	})

export const repeatedId = (id: string) => `“${id}” is used more than once`

/** The text the person had on the screen: another one is not what they answered. */
const SeenSchema = {
	given: z.string(),
	then: z.string(),
}

export const CaseChangeSchema = z.discriminatedUnion('answer', [
	z.object({
		...SeenSchema,
		answer: z.literal('right'),
	}),
	z.object({
		...SeenSchema,
		answer: z.literal('wrong'),
		comment: z.string().trim().min(1).max(10_000),
	}),
])

export const NewCaseSchema = z.object({
	path: CaseSchema.in.shape.path,
	text: TextSchema,
})

export type Case = z.infer<typeof CaseSchema>
export type CaseFile = z.infer<typeof CaseFileSchema>
export type CaseChange = z.infer<typeof CaseChangeSchema>
export type NewCase = z.infer<typeof NewCaseSchema>

export type CaseFileState = {
	app: string | null
	cases: Case[]
	/** The whole file is out until its merge conflict is solved. */
	conflict: boolean
	feature: string
	/** The file's name, inside the folder of cases. */
	file: string
	/** What could not be read in it, and why. */
	problems: string[]
}

/** Every file, and the cases of the screen that asked. */
export type CasesState = {
	files: (Omit<CaseFileState, 'cases'> & {
		cases: (Case & {
			on_screen: boolean
		})[]
	})[]
}
