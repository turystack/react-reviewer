import type {
	DesignContext,
	ElementAnchor,
	MarkStatus,
	NewMark,
} from '../schema.js'

export const STATUS_LABELS: Record<MarkStatus, string> = {
	approved: 'Approved',
	open: 'Open',
	reopened: 'Reopened',
	resolved: 'To check',
}

export const marksCount = (count: number) =>
	count === 0 ? 'No marks' : `${count} ${count === 1 ? 'mark' : 'marks'}`

/** Which files are out, and for how long. */
export function conflictsLabel(files: string[]): string {
	const others = files.length - 3
	const names = files.slice(0, 3).join(', ')

	return files.length === 1
		? `${names} has a merge conflict. What is in it comes back once it is solved.`
		: `${files.length} files have a merge conflict: ${names}${others > 0 ? ` and ${others} more` : ''}. What is in them comes back once they are solved.`
}

/** The name of the cases, in one place. The short one is for narrow screens. */
export const CASES_LABEL = {
	full: 'Test cases',
	short: 'Cases',
}

const ROLE_LABELS: Record<string, string> = {
	button: 'Button',
	cell: 'Cell',
	checkbox: 'Checkbox',
	columnheader: 'Column',
	combobox: 'Field',
	dialog: 'Dialog',
	heading: 'Heading',
	img: 'Image',
	link: 'Link',
	listitem: 'Item',
	menuitem: 'Menu item',
	row: 'Row',
	tab: 'Tab',
	table: 'Table',
	textbox: 'Field',
}

function shorten(text: string, limit = 44): string {
	return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text
}

type Labeled = {
	element: Pick<ElementAnchor, 'name' | 'role' | 'text'> | null
	mark: Pick<NonNullable<NewMark['mark']>, 'covers' | 'mode'> | null
}

/** What was marked, said the way someone sees it on the screen. */
export function targetLabel(mark: Labeled): string {
	if (!mark.mark) {
		return 'General note'
	}

	if (mark.mark.mode === 'page') {
		return 'Whole page'
	}

	if (mark.mark.mode === 'area') {
		const [first] = mark.mark.covers

		return first ? `Area with “${shorten(first)}”` : 'Area of the screen'
	}

	const label = ROLE_LABELS[mark.element?.role ?? '']
	const text = mark.element?.name || mark.element?.text

	return text
		? `${label ? `${label} ` : ''}“${shorten(text)}”`
		: (label ?? 'Element')
}

/** How the Design had the app when the mark was made. */
export function designLabel({ scenarios, session }: DesignContext): string {
	const details = [
		...(session
			? [
					`${session} session`,
				]
			: []),
		...Object.entries(scenarios).map(
			([operation, scenario]) => `${operation}: ${scenario}`,
		),
	]

	return `Made in the Design${details.length > 0 ? ` (${details.join(', ')})` : ''}`
}

const DAY_MS = 86_400_000

/** The day something happened, the short way. */
export function whenLabel(text: string, now = new Date()): string {
	const date = new Date(text)

	if (Number.isNaN(date.getTime())) {
		return ''
	}

	const dayOf = (value: Date) => new Date(value).setHours(0, 0, 0, 0)
	const days = Math.round((dayOf(now) - dayOf(date)) / DAY_MS)

	return days === 0
		? 'Today'
		: days === 1
			? 'Yesterday'
			: date.toLocaleDateString('en-US', {
					day: 'numeric',
					month: 'short',
					year:
						date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
				})
}

export function roundLabel(round: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})-[a-z]+-(\d+)(?:-\w+)?$/u.exec(round)

	if (!match) {
		return round
	}

	const [, year, month, day, order] = match
	const date = new Date(Number(year), Number(month) - 1, Number(day))

	return `Round ${order} · ${date.toLocaleDateString('en-US', {
		day: 'numeric',
		month: 'short',
	})}`
}
