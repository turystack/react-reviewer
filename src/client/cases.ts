import { type CaseMemory, caseKeyOf } from './case-memory.js'
import { keepTabInside } from './composer.js'
import { element, icon } from './dom.js'
import { talkOf } from './talk.js'
import { CASES_LABEL, whenLabel } from './words.js'

import type { CaseChange, CasesState } from '../case-schema.js'

type FileState = CasesState['files'][number]
type Entry = FileState['cases'][number]

export type CasesView = CaseMemory & {
	app: string
	/** The missing case about to be deleted. */
	confirming: string | null
	state: CasesState
}

export type CasesHooks = {
	onAdd: (file: string, text: string) => void
	onAnswer: (file: string, id: string, change: CaseChange) => void
	/** Shows the change, with the focus on the control of that name. */
	onChange: (change: Partial<CasesView>, focus?: string) => void
	onClose: () => void
	onDelete: (file: string, id: string) => void
	onOpen: (address: string, key: string) => void
	/** Keeps what is being typed, without drawing again. */
	onType: (change: Partial<CasesView>) => void
}

const button = (
	label: string,
	key: string,
	click: () => void,
	className = '',
	attributes: Record<string, string> = {},
) =>
	element(
		'button',
		{
			attributes: {
				'data-key': key,
				type: 'button',
				...attributes,
			},
			class: className,
			on: {
				click,
			},
		},
		label,
	)

const small = (text: string) =>
	element(
		'p',
		{
			class: 'small',
		},
		text,
	)

const isWaiting = ({ kind, status }: Entry) =>
	kind === 'decision' && status === 'pending'

const wordsOf = ({ given, then }: Pick<Entry, 'given' | 'then'>) =>
	then ? `${given} → ${then}` : given

const waitingLabel = (count: number) =>
	count > 0 ? `${count} waiting` : 'All answered'

/** A text field with its two buttons. `Enter` saves, `Shift+Enter` breaks the line. */
function writer(options: {
	key: string
	label: string
	onCancel: () => void
	onSave: (text: string) => void
	onType: (text: string) => void
	save: string
	text: string
}): HTMLElement {
	const problem = element('p', {
		attributes: {
			role: 'alert',
		},
		class: 'error',
	})
	const field = element('textarea', {
		attributes: {
			'aria-label': options.label,
			'data-key': options.key,
			placeholder: options.label,
			rows: '2',
		},
		on: {
			input: () => options.onType(field.value),
			keydown: (event) => {
				if (event.key === 'Escape') {
					event.preventDefault()
					options.onCancel()
				} else if (
					event.key === 'Enter' &&
					!event.shiftKey &&
					!event.isComposing
				) {
					event.preventDefault()

					if (!event.repeat) {
						save()
					}
				} else {
					keepTabInside(event, field.closest('.list') ?? field)
				}
			},
		},
	})
	field.value = options.text

	function save() {
		const text = field.value.trim()

		if (text) {
			options.onSave(text)
		} else {
			problem.textContent = 'Write it down to save.'
			field.focus()
		}
	}

	return element(
		'div',
		{
			class: 'reply',
		},
		field,
		problem,
		element(
			'div',
			{
				class: 'foot',
			},
			element('span', {
				class: 'space',
			}),
			button('Cancel', `cancel:${options.key}`, options.onCancel),
			button(options.save, `save:${options.key}`, save, 'main'),
		),
	)
}

/** What was answered before the text changed, or what was asked for. */
function historyOf(entry: Entry): string | null {
	const { last_answer: last, status } = entry

	if (
		status !== 'pending' ||
		!last ||
		(last.given === entry.given && last.then === entry.then)
	) {
		return null
	}

	return last.then
		? `Changed since ${last.answered_by ?? 'you'} answered ${last.status === 'right' ? 'Right' : 'Wrong'} to “${wordsOf(last)}”`
		: `${last.answered_by ?? 'You'} asked for “${last.given}”`
}

function itemOf(
	{ app: owner, file }: FileState,
	entry: Entry,
	view: CasesView,
	hooks: CasesHooks,
): HTMLElement {
	const { given, id, kind, last_answer: last, messages, open, status } = entry
	const key = caseKeyOf(file, id)
	const writing = view.writing?.key === key ? view.writing : null
	const history = historyOf(entry)
	const unwritten = entry.then === ''
	const seen = {
		given,
		then: entry.then,
	}
	// A path only leads somewhere inside its own app.
	const address =
		open && (open.startsWith('/') && owner && owner !== view.app ? null : open)
	const answer = (value: 'right' | 'wrong', label: string, click: () => void) =>
		button(label, `${value}:${key}`, click, value, {
			'aria-label': `${label}: ${given}`,
			'aria-pressed': String(status === value),
		})
	const answers = unwritten
		? [
				button(
					view.confirming === key ? 'Really delete' : 'Delete',
					`delete:${key}`,
					() =>
						view.confirming === key
							? hooks.onDelete(file, id)
							: hooks.onChange({
									confirming: key,
								}),
					view.confirming === key ? 'danger' : '',
				),
			]
		: [
				answer('right', 'Right', () =>
					hooks.onAnswer(file, id, {
						...seen,
						answer: 'right',
					}),
				),
				answer('wrong', 'Wrong', () =>
					hooks.onChange(
						{
							writing: writing ?? {
								key,
								text: '',
							},
						},
						`text:${key}`,
					),
				),
			]

	return element(
		'article',
		{
			attributes: {
				'aria-current': view.focused === key ? 'true' : null,
			},
			class: `card case ${kind}${status === 'pending' ? '' : ' answered'}${view.focused === key ? ' focused' : ''}`,
		},
		address &&
			button('', `open:${key}`, () => hooks.onOpen(address, key), 'cover', {
				'aria-label': `Open: ${given}`,
				title: 'Open',
			}),
		element(
			'div',
			{
				class: 'words',
			},
			element(
				'p',
				{
					class: unwritten ? 'then' : 'given',
				},
				given,
				address && icon('go'),
			),
			!unwritten &&
				element(
					'p',
					{
						class: 'then',
					},
					entry.then,
				),
		),
		kind === 'decision' &&
			!writing &&
			element(
				'div',
				{
					class: 'answers',
				},
				...answers,
			),
		history && small(history),
		// What is wrong already says who found it.
		status === 'right' &&
			last?.answered_by &&
			small(`${last.answered_by}, ${whenLabel(last.answered_at)}`),
		unwritten &&
			small(
				`Added by ${last?.answered_by ?? 'you'}. Your agent still has to write it.`,
			),
		talkOf(
			messages.map(({ author, created_at: at, created_by: name, text }) => ({
				at,
				name,
				text,
				who: author === 'agent' ? 'agent' : 'person',
			})),
		),
		writing &&
			writer({
				key: `text:${key}`,
				label: 'What is wrong?',
				onCancel: () =>
					hooks.onChange(
						{
							writing: null,
						},
						`wrong:${key}`,
					),
				onSave: (comment) =>
					hooks.onAnswer(file, id, {
						...seen,
						answer: 'wrong',
						comment,
					}),
				onType: (text) =>
					hooks.onType({
						writing: {
							key,
							text,
						},
					}),
				save: 'Save',
				text: writing.text,
			}),
	)
}

/** The cases of one feature: by group, then the rules every screen follows. */
function featureOf(
	file: FileState,
	cases: Entry[],
	named: boolean,
	view: CasesView,
	hooks: CasesHooks,
): HTMLElement[] {
	const items = (entries: Entry[]) =>
		entries.map((entry) => itemOf(file, entry, view, hooks))
	const decisions = cases.filter(({ kind }) => kind === 'decision')
	const groups = new Set(decisions.map(({ group }) => group))
	const rules = cases.filter(({ kind }) => kind === 'default')
	const expanded = view.expanded.includes(file.file)
	const waiting = cases.filter(isWaiting).length

	return [
		...(named
			? [
					element(
						'div',
						{
							class: 'feature',
						},
						element('h2', {}, file.feature),
						file.app && small(file.app),
						element('span', {
							class: 'space',
						}),
						small(waitingLabel(waiting)),
					),
				]
			: []),
		...[
			...groups,
		].flatMap((title) => [
			element(
				'div',
				{
					class: 'group',
				},
				element('h3', {}, title),
			),
			...items(decisions.filter(({ group }) => group === title)),
		]),
		...(rules.length > 0
			? [
					element(
						'button',
						{
							attributes: {
								'aria-expanded': String(expanded),
								'data-key': `rules:${file.file}`,
								type: 'button',
							},
							class: 'fold',
							on: {
								click: () =>
									hooks.onChange({
										expanded: expanded
											? view.expanded.filter((name) => name !== file.file)
											: [
													...view.expanded,
													file.file,
												],
									}),
							},
						},
						icon('chevron'),
						`Covered by default ${rules.length}`,
					),
					...(expanded ? items(rules) : []),
				]
			: []),
	]
}

function missingOf(
	shown: FileState[],
	view: CasesView,
	hooks: CasesHooks,
): HTMLElement | null {
	const [first] = shown
	const { adding } = view

	if (!first) {
		return null
	}

	if (!adding) {
		return element(
			'div',
			{
				class: 'missing',
			},
			button(
				'Add a missing case',
				'add',
				() =>
					hooks.onChange(
						{
							adding: {
								file: first.file,
								text: '',
							},
						},
						'text:add',
					),
				'quiet',
			),
		)
	}

	const target = shown.find(({ file }) => file === adding.file) ?? first
	let text = adding.text
	const choice = element(
		'select',
		{
			attributes: {
				'aria-label': 'Where it belongs',
				'data-key': 'feature',
			},
		},
		...shown.map(({ feature, file }) =>
			element(
				'option',
				{
					attributes: {
						selected: file === target.file,
						value: file,
					},
				},
				feature,
			),
		),
	)
	const typed = () =>
		hooks.onType({
			adding: {
				file: choice.value,
				text,
			},
		})
	choice.addEventListener('change', typed)

	return element(
		'div',
		{
			class: 'missing',
		},
		shown.length > 1 && choice,
		writer({
			key: 'text:add',
			label: 'What should happen, and when?',
			onCancel: () =>
				hooks.onChange(
					{
						adding: null,
					},
					'add',
				),
			onSave: (saved) => hooks.onAdd(choice.value, saved),
			onType: (next) => {
				text = next
				typed()
			},
			save: 'Add',
			text,
		}),
	)
}

/** What the screen does, a situation and its result at a time, for a person to answer. */
export function createCases(view: CasesView, hooks: CasesHooks): HTMLElement {
	const { scope } = view
	const casesIn = (wanted: CasesView['scope'], { cases }: FileState) =>
		wanted === 'project' ? cases : cases.filter(({ on_screen }) => on_screen)
	const allIn = (wanted: CasesView['scope']) =>
		view.state.files.flatMap((file) => casesIn(wanted, file))
	const shown = view.state.files.filter(
		(file) => casesIn(scope, file).length > 0,
	)
	const asked = allIn(scope).filter(({ kind }) => kind === 'decision')
	const waiting = asked.filter(isWaiting).length
	// With every case on this screen, the two would show the same.
	const hasOthers = allIn('project').length > allIn('screen').length
	const tab = (value: CasesView['scope'], label: string) =>
		button(
			label,
			`scope:${value}`,
			() =>
				hooks.onChange({
					scope: value,
				}),
			'',
			{
				'aria-pressed': String(scope === value),
			},
		)
	const node: HTMLElement = element(
		'aside',
		{
			attributes: {
				'aria-label': CASES_LABEL.full,
				role: 'dialog',
				tabindex: '-1',
			},
			class: 'surface list cases',
			on: {
				keydown: (event) => {
					if (event.key === 'Escape') {
						event.preventDefault()
						hooks.onClose()
					} else {
						keepTabInside(event, node)
					}
				},
			},
		},
		element(
			'header',
			{},
			element('h2', {}, CASES_LABEL.full),
			asked.length > 0 && small(waitingLabel(waiting)),
			element('span', {
				class: 'space',
			}),
			element(
				'button',
				{
					attributes: {
						'aria-label': `Close ${CASES_LABEL.full.toLowerCase()}`,
						'data-key': 'close',
						type: 'button',
					},
					class: 'square',
					on: {
						click: hooks.onClose,
					},
				},
				icon('close'),
			),
		),
		hasOthers &&
			element(
				'div',
				{
					class: 'tabs',
				},
				tab('screen', 'This screen'),
				tab('project', 'Whole project'),
			),
		element(
			'div',
			{
				class: 'scroll',
			},
			...view.state.files.flatMap(({ problems }) =>
				problems.map((problem) =>
					element(
						'p',
						{
							attributes: {
								role: 'alert',
							},
							class: 'error',
						},
						problem,
					),
				),
			),
			shown.length === 0 &&
				element(
					'p',
					{
						class: 'empty',
					},
					scope === 'screen' && hasOthers
						? 'No cases for this screen yet. The other screens are in Whole project.'
						: 'No cases yet. Your agent writes them, and you answer here.',
				),
			...shown.flatMap((file) =>
				featureOf(
					file,
					casesIn(scope, file),
					scope === 'project' || shown.length > 1,
					view,
					hooks,
				),
			),
			missingOf(shown, view, hooks),
		),
	)

	return node
}
