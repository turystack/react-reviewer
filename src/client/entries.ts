import type { Mark, ReviewState } from '../schema.js'

export type Entry = {
	mark: Mark
	round: string
}

export const keyOf = ({
	mark,
	round,
}: {
	mark: Pick<Mark, 'id'>
	round: string
}) => `${round}/${mark.id}`

export function entriesOf({ rounds }: ReviewState): Entry[] {
	return rounds.flatMap(({ marks, round }) =>
		marks.map((mark) => ({
			mark,
			round,
		})),
	)
}

export const isOpen = ({ status }: Pick<Mark, 'status'>) =>
	status === 'open' || status === 'reopened'

export type ListFilter = 'all' | 'approved' | 'check' | 'open'

export const FILTERS: Record<ListFilter, (mark: Mark) => boolean> = {
	all: () => true,
	approved: ({ status }) => status === 'approved',
	check: ({ status }) => status === 'resolved',
	open: isOpen,
}
