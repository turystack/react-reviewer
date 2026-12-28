export type Numbered = {
	created_at: string
	id: string
	number: number
	round: string
}

const before = (left: string, right: string) =>
	left === right ? 0 : left < right ? -1 : 1

/**
 * Two people may give the same number to their marks before they merge. The
 * oldest keeps it, and each of the others takes the next free one. It depends
 * only on what is in the marks, so every computer gets to the same numbers.
 */
export function repeatedNumbers<T extends Numbered>(
	marks: T[],
	kept: number[],
	highest: number,
): {
	mark: T
	number: number
}[] {
	const taken = new Set(kept)
	let last = highest

	return [
		...marks,
	]
		.sort(
			(left, right) =>
				before(left.created_at, right.created_at) ||
				before(left.round, right.round) ||
				before(left.id, right.id),
		)
		.filter(({ number }) => {
			const repeated = taken.has(number)
			taken.add(number)

			return repeated
		})
		.map((mark) => {
			last += 1

			return {
				mark,
				number: last,
			}
		})
}
