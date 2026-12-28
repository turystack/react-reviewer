import type { ComponentMatch } from './components.js'
import { element, icon } from './dom.js'
import type { Draft } from './draft.js'
import { targetLabel } from './words.js'

import type { Rect, Scope } from '../schema.js'

const GAP = 12
const EDGE = 8

export type ComposerHooks = {
	onCancel: () => void
	onChange: (draft: Draft) => void
	onDelete: () => void
	onMatches: (rects: Rect[]) => void
	onSave: (draft: Draft) => void
}

export type Composer = {
	draft: () => Draft
	focus: () => void
	node: HTMLElement
	/** Puts the box next to the mark, without covering it when there is room. */
	place: (rect: Rect | null) => void
	refreshMatches: () => void
	setBusy: (busy: boolean) => void
	setError: (message: string | null) => void
}

export function createComposer(
	initial: Draft,
	matches: ComponentMatch[],
	hooks: ComposerHooks,
): Composer {
	let draft = initial
	let discarding = false
	const isNote = draft.mark.mark === null
	const editing = draft.editing !== null

	const update = (change: Partial<Draft>) => {
		draft = {
			...draft,
			...change,
		}
		hooks.onChange(draft)
	}

	const textarea = element('textarea', {
		attributes: {
			'aria-label': 'Comment',
			placeholder: isNote
				? 'What applies to the whole product?'
				: 'What about this?',
			rows: '3',
		},
		on: {
			input: () => {
				update({
					comment: textarea.value,
				})
				setError(null)
			},
		},
	})
	textarea.value = draft.comment

	const counter = element('p', {
		attributes: {
			'aria-live': 'polite',
		},
		class: 'small',
	})

	function chosen(): ComponentMatch | undefined {
		const { scope } = draft

		return scope.type === 'component'
			? matches.find(({ name }) => name === scope.component)
			: undefined
	}

	function refreshMatches() {
		const match = chosen()
		const { total, visible } = match?.matches() ?? {
			total: 0,
			visible: [],
		}
		hooks.onMatches(visible)

		if (draft.scope.type !== 'component') {
			return
		}

		counter.textContent = match
			? total === 0
				? 'None in sight on this screen'
				: `${total} on this screen, outlined`
			: 'The marked place is not on this screen, so there is nothing to count.'

		if (match && total !== draft.scope.matches_on_page) {
			update({
				scope: {
					...draft.scope,
					matches_on_page: total,
				},
			})
		}
	}

	function setScope(scope: Scope) {
		update({
			scope,
		})
		nested.classList.toggle('hidden', scope.type !== 'component')
		refreshMatches()
	}

	// After the first one that fills the screen, only the app's structure is left.
	const screenIndex = matches.findIndex(({ kind }) => kind === 'Screen')
	const known: Pick<ComponentMatch, 'kind' | 'name'>[] =
		matches.length > 0
			? matches.slice(0, screenIndex < 0 ? undefined : screenIndex + 1)
			: draft.mark.components.map((name) => ({
					kind: 'Component',
					name,
				}))
	const picker = element(
		'select',
		{
			attributes: {
				'aria-label': 'Which component, smallest to largest',
			},
		},
		...known.map(({ kind, name }) => {
			const option = element('option', {
				attributes: {
					value: name,
				},
			})
			option.textContent = `${kind} · ${name}`

			return option
		}),
	)

	if (draft.scope.type === 'component') {
		picker.value = draft.scope.component
	}

	const pick = () =>
		setScope({
			component: picker.value,
			matches_on_page: 0,
			type: 'component',
		})
	picker.addEventListener('change', pick)

	const nested = element(
		'div',
		{
			class: `nested${draft.scope.type === 'component' ? '' : ' hidden'}`,
		},
		picker,
		counter,
	)

	const scopeChoice = (
		type: 'component' | 'here',
		label: string,
		select: () => void,
	) => {
		const input = element('input', {
			attributes: {
				name: 'scope',
				type: 'radio',
			},
		})
		input.checked = draft.scope.type === type
		input.addEventListener('change', select)

		return element(
			'label',
			{
				class: 'choice',
			},
			input,
			label,
		)
	}

	const reach =
		draft.scope.type !== 'general' &&
		element(
			'fieldset',
			{},
			element('legend', {}, 'Applies to'),
			scopeChoice('here', 'Only here', () =>
				setScope({
					type: 'here',
				}),
			),
			known.length > 0 &&
				scopeChoice('component', 'Everywhere this component is used', pick),
			known.length > 0 && nested,
		)

	const problem = element('p', {
		attributes: {
			role: 'alert',
		},
		class: 'error hidden',
	})

	function setError(message: string | null) {
		problem.textContent = message ?? ''
		problem.classList.toggle('hidden', !message)
	}

	function save() {
		if (saveButton.disabled) {
			return
		}

		if (!draft.comment.trim()) {
			setError('Write a comment to save.')
			textarea.focus()

			return
		}

		hooks.onSave({
			...draft,
			comment: draft.comment.trim(),
		})
	}

	function cancel() {
		if (draft.comment.trim() === initial.comment.trim() || discarding) {
			hooks.onCancel()

			return
		}

		discarding = true
		cancelButton.textContent = 'Discard'
		cancelButton.classList.add('danger')
		setError('What you wrote is not saved yet.')
	}

	const saveButton = element(
		'button',
		{
			attributes: {
				type: 'button',
			},
			class: 'main',
			on: {
				click: save,
			},
		},
		'Save',
	)
	const cancelButton = element(
		'button',
		{
			attributes: {
				type: 'button',
			},
			on: {
				click: cancel,
			},
		},
		'Cancel',
	)

	const node = element(
		'section',
		{
			attributes: {
				'aria-label': editing ? 'Edit mark' : 'New mark',
				role: 'dialog',
			},
			class: 'surface composer',
			on: {
				keydown: (event) => {
					if (event.key === 'Escape') {
						event.preventDefault()
						cancel()
					} else if (
						event.key === 'Enter' &&
						!event.shiftKey &&
						!event.isComposing &&
						!(event.composedPath()[0] instanceof HTMLButtonElement)
					) {
						event.preventDefault()
						save()
					} else {
						keepTabInside(event, node)
					}
				},
			},
		},
		element(
			'div',
			{
				class: 'head',
			},
			draft.editing &&
				element(
					'span',
					{
						class: 'badge',
					},
					String(draft.editing.number),
				),
			element('h2', {}, targetLabel(draft.mark)),
			element(
				'button',
				{
					attributes: {
						'aria-label': 'Close',
						type: 'button',
					},
					class: 'square',
					on: {
						click: cancel,
					},
				},
				icon('close'),
			),
		),
		textarea,
		reach,
		problem,
		element(
			'div',
			{
				class: 'foot',
			},
			editing &&
				element(
					'button',
					{
						attributes: {
							type: 'button',
						},
						class: 'danger',
						on: {
							click: () => hooks.onDelete(),
						},
					},
					'Delete',
				),
			element('span', {
				class: 'space',
			}),
			cancelButton,
			saveButton,
		),
	)

	return {
		draft: () => draft,
		focus() {
			textarea.focus({
				preventScroll: true,
			})
			textarea.setSelectionRange(textarea.value.length, textarea.value.length)
		},
		node,
		place(rect) {
			const { height, width } = node.getBoundingClientRect()
			const maxX = window.innerWidth - width - EDGE
			const maxY = window.innerHeight - height - EDGE
			const clamp = (value: number, max: number) =>
				Math.max(EDGE, Math.min(value, max))

			if (!rect) {
				node.style.left = `${clamp((window.innerWidth - width) / 2, maxX)}px`
				node.style.top = `${clamp((window.innerHeight - height) / 2, maxY)}px`

				return
			}

			const right = rect.x + rect.width + GAP
			const left = rect.x - width - GAP
			const below = rect.y + rect.height + GAP
			const above = rect.y - height - GAP
			const spot =
				below <= maxY
					? [
							rect.x,
							below,
						]
					: right <= maxX
						? [
								right,
								rect.y,
							]
						: left >= EDGE
							? [
									left,
									rect.y,
								]
							: [
									rect.x,
									above >= EDGE ? above : maxY,
								]
			node.style.left = `${clamp(spot[0] ?? EDGE, maxX)}px`
			node.style.top = `${clamp(spot[1] ?? EDGE, maxY)}px`
		},
		refreshMatches,
		setBusy(busy) {
			saveButton.disabled = busy
			saveButton.textContent = busy ? 'Saving…' : 'Save'
		},
		setError,
	}
}

/** Tab goes around inside the box, instead of falling on the frozen page. */
export function keepTabInside(event: KeyboardEvent, container: HTMLElement) {
	if (event.key !== 'Tab') {
		return
	}

	const stops = [
		...container.querySelectorAll<HTMLElement>(
			'button:not(:disabled, [tabindex="-1"]), textarea, select, input:not([type="radio"]), input[type="radio"]:checked',
		),
	].filter((stop) => stop.getClientRects().length > 0)
	const current = event.composedPath()[0]
	const index = stops.indexOf(current as HTMLElement)
	const next = event.shiftKey ? index - 1 : index + 1
	event.preventDefault()
	stops.at(next % stops.length)?.focus()
}
