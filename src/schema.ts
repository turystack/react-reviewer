import { z } from 'zod'

/**
 * The format of a round: `.review/<round>/round.json`, and a file per mark next
 * to it. The bar writes them; an agent reads them and answers in the same
 * files. Extra keys are kept: whoever resolves a mark may write down more than
 * the bar knows.
 */

export const MarkStatusSchema = z.enum([
	'open',
	'resolved',
	'approved',
	'reopened',
])

export const MarkModeSchema = z.enum([
	'element',
	'area',
	'page',
])

const RectSchema = z.object({
	height: z.number(),
	width: z.number(),
	x: z.number(),
	y: z.number(),
})

const PointSchema = z.object({
	x: z.number(),
	y: z.number(),
})

/** Only the file name, inside the round's folder: never a path. */
export const ScreenshotNameSchema = z
	.string()
	.max(120)
	.regex(/^[A-Za-z0-9][A-Za-z0-9_-]*\.(png|jpg|jpeg|webp)$/u)

/** The name of the mark's file, without `.json`: what tells two marks apart. */
export const MarkIdSchema = z
	.string()
	.max(80)
	.regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/u)

/** Who did it, by the name in git. Missing in what earlier versions wrote. */
const PersonSchema = z.string().min(1).max(80).optional()

export const ScopeSchema = z.discriminatedUnion('type', [
	z.object({
		type: z.literal('here'),
	}),
	z.object({
		component: z.string().min(1).max(200),
		matches_on_page: z.number().int().min(0),
		type: z.literal('component'),
	}),
	z.object({
		type: z.literal('general'),
	}),
])

export const ElementSchema = z.object({
	/** The row, card or list item around it repeats on the screen. */
	in_repeated_item: z.boolean(),
	/** Name of the dialog or panel the element was in, or null. */
	inside_dialog: z.string().max(500).nullable(),
	name: z.string().max(500),
	/** Nearby texts, to tell equal elements apart. */
	near: z.array(z.string().max(200)).max(12),
	/** The nearby texts only this list item has: the customer, the number. */
	near_only_here: z.array(z.string().max(200)).max(12),
	role: z.string().max(80),
	selector: z.string().max(2000),
	tag: z.string().max(80),
	text: z.string().max(500),
})

export const ResolutionSchema = z.looseObject({
	resolved_at: z.string().optional(),
	/** One screenshot per screen touched, by its file name in the round's folder. */
	screens: z
		.array(
			z.looseObject({
				screenshot: ScreenshotNameSchema,
				title: z.string().max(500).optional(),
				url: z.string().max(4000).optional(),
			}),
		)
		.default([]),
	/** What was done, in plain sentences. */
	summary: z.string().min(1).max(10_000),
})

export const MessageSchema = z.looseObject({
	author: z.enum([
		'owner',
		'agent',
	]),
	created_at: z.string().optional(),
	created_by: PersonSchema,
	text: z.string().min(1).max(10_000),
})

/** The page that showed the app in a frame, and how it was set there. */
export const DesignContextSchema = z.object({
	/** By operation, the ones that were not answering as usual. */
	scenarios: z.record(z.string().max(200), z.string().max(200)),
	/** Who the app was opened as, when the page has that. */
	session: z.string().max(80).optional(),
	url: z.string().max(4000),
})

/** What the bar sends. Number, status and file names belong to the server. */
export const NewMarkSchema = z.object({
	app: z.string().min(1).max(80),
	comment: z.string().trim().min(1).max(10_000),
	component_files: z.record(z.string().max(200), z.string().max(1000)),
	components: z.array(z.string().max(200)).max(60),
	/** Only in a mark made inside the Design. */
	design: DesignContextSchema.optional(),
	element: ElementSchema.nullable(),
	mark: z
		.object({
			/** Free area: its position from the corner of the element around it. */
			area_in_element: RectSchema.nullable(),
			click_in_element: PointSchema.nullable(),
			/** Free area: what was inside it. */
			covers: z.array(z.string().max(200)).max(20),
			in_document: RectSchema,
			in_viewport: RectSchema,
			mode: MarkModeSchema,
		})
		.nullable(),
	page_title: z.string().max(500),
	scope: ScopeSchema,
	screen: z.object({
		height: z.number(),
		locale: z.string().max(40),
		pixel_ratio: z.number(),
		theme: z.enum([
			'light',
			'dark',
		]),
		width: z.number(),
	}),
	scroll: z.object({
		containers: z
			.array(
				z.object({
					left: z.number(),
					selector: z.string().max(2000),
					top: z.number(),
				}),
			)
			.max(40),
		window: PointSchema,
	}),
	url: z.url().max(4000),
})

export const MarkSchema = z.looseObject({
	...NewMarkSchema.shape,
	created_at: z.string(),
	created_by: PersonSchema,
	id: MarkIdSchema,
	messages: z.array(MessageSchema).default([]),
	/** For people to talk about it. Two marks may have the same after a merge, until the bar gives one of them the next free number. */
	number: z.number().int().positive(),
	/** Earlier resolutions, from when the mark was reopened. */
	previous_resolutions: z.array(ResolutionSchema).default([]),
	resolution: ResolutionSchema.nullable(),
	screenshots: z.object({
		crop: ScreenshotNameSchema.nullable(),
		screen: ScreenshotNameSchema.nullable(),
	}),
	status: MarkStatusSchema,
})

export const RoundSchema = z.looseObject({
	finished_at: z.string().nullable(),
	/** The highest number deleted from it: it never comes back. */
	last_number: z.number().int().min(0).optional(),
	round: z.string(),
	started_at: z.string(),
	started_by: PersonSchema,
	version: z.literal(2),
})

export const MarkChangeSchema = z.discriminatedUnion('action', [
	z.object({
		action: z.literal('edit'),
		comment: NewMarkSchema.shape.comment,
		scope: ScopeSchema,
	}),
	z.object({
		action: z.literal('approve'),
	}),
	z.object({
		action: z.literal('reopen'),
		comment: NewMarkSchema.shape.comment,
	}),
	z.object({
		action: z.literal('reply'),
		comment: NewMarkSchema.shape.comment,
	}),
])

export type Rect = z.infer<typeof RectSchema>
export type MarkStatus = z.infer<typeof MarkStatusSchema>
export type Scope = z.infer<typeof ScopeSchema>
export type ElementAnchor = z.infer<typeof ElementSchema>
export type DesignContext = z.infer<typeof DesignContextSchema>
export type NewMark = z.infer<typeof NewMarkSchema>
export type Mark = z.infer<typeof MarkSchema>
export type MarkChange = z.infer<typeof MarkChangeSchema>
export type Round = z.infer<typeof RoundSchema>

export type RoundState = {
	/** Files with a merge conflict, by their path in the folder of the records. */
	conflicts: string[]
	finished_at: string | null
	marks: Mark[]
	/** Started by who is asking: **Done** closes only this one's. */
	mine: boolean
	/** What could not be read, and why. */
	problems: string[]
	round: string
}

export type ReviewState = {
	rounds: RoundState[]
}

/** What the bar needs to draw one mark over the page. */
export type PageMark = Pick<
	Mark,
	'comment' | 'element' | 'id' | 'mark' | 'number' | 'status'
>

/**
 * What the bar shows while nothing is open: the counts of every round, and the
 * marks of one page. The rounds themselves come when the list opens.
 */
export type PageState = {
	can_finish: boolean
	check: number
	/** Files with a merge conflict: what is in them is not on the bar. */
	conflicts: string[]
	entries: {
		mark: PageMark
		round: string
	}[]
	open: number
	/** Cases of this screen still waiting; null in a project without cases. */
	waiting_cases: number | null
}
