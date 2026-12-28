import {
	locate,
	nameOf,
	reachableControls,
	roleOf,
	targetAt,
	textOf,
} from './anchor.js'
import { api, onDiskChange } from './api.js'
import { createBar } from './bar.js'
import {
	crop,
	drawMark,
	type Print,
	printFromText,
	printToText,
} from './canvas.js'
import {
	type BareMark,
	generalNote,
	markArea,
	markElement,
	markPage,
	markRect,
	pageTheme,
} from './capture-mark.js'
import {
	type CaseMemory,
	caseKeyOf,
	isCaseKey,
	NEW_MEMORY,
	readCaseMemory,
	writeCaseMemory,
} from './case-memory.js'
import type { CasesHooks, CasesView } from './cases.js'
import { type ComponentMatch, componentsAt } from './components.js'
import { type Composer, createComposer } from './composer.js'
import {
	createFrames,
	FRAME,
	framedIn,
	joinDesign,
	type Side,
	tellDesign,
} from './design.js'
import { element, icon } from './dom.js'
import {
	clearDraft,
	type Draft,
	readDraft,
	readPrint,
	saveDraft,
	savePrint,
} from './draft.js'
import { type Entry, entriesOf, FILTERS, keyOf } from './entries.js'
import { isUncovered, rectOf, visiblePart } from './geometry.js'
import { createIsolation } from './isolation.js'
import { arriveAt, forgetJump, goTo, pendingJump } from './jump.js'
import type { ListHooks, ListView } from './list.js'
import {
	type ListMemory,
	readListMemory,
	writeListMemory,
} from './list-memory.js'
import {
	DIALOG,
	EDGE,
	inside,
	markerSpot,
	otherSideIsClear,
	type Place,
	readPlace,
	spotFor,
	toPosition,
	writePlace,
} from './place.js'
import { createPositionMenu } from './position-menu.js'
import { STYLES } from './styles.js'
import { conflictsLabel, marksCount, targetLabel } from './words.js'

import type { Position } from '../positions.js'
import type { PageState, Rect, ReviewState } from '../schema.js'

const HOST = 'data-react-reviewer'
const DRAG_START = 5
const PULSE_MS = 3600
/** Up to here a panel takes the whole screen, and would hide the place it goes to. */
const NARROW = 640
const NO_PAGE: PageState = {
	can_finish: false,
	check: 0,
	conflicts: [],
	entries: [],
	open: 0,
	waiting_cases: null,
}

type PageEntry = PageState['entries'][number]

/** The capture library is most of the code: it only comes for a screenshot. */
async function takePrint(): Promise<Print> {
	const print = await import('./print.js')

	return print.takePrint()
}

/** Loaded with the first opening: most sessions only mark. */
const loadCases = () => import('./cases.js')
const loadList = () => import('./list.js')

function start() {
	if (document.querySelector(`[${HOST}]`)) {
		return
	}

	const gate = document.querySelector('[data-react-reviewer-gate]')
	const app = gate?.getAttribute('data-app') || 'app'
	const usual = toPosition(gate?.getAttribute('data-position')) ?? 'bottom'

	// A sibling of the body, not a child: a page's dialogs hide and disable its children.
	const host = document.createElement('div')
	host.setAttribute(HOST, '')
	host.style.cssText =
		'all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;'
	const shadow = host.attachShadow({
		mode: 'open',
	})
	const style = element('style')
	style.textContent = STYLES
	const outlines = element('div')
	const markers = element('div')
	const surfaces = element('div')
	const dock = element('div')
	const menus = element('div')
	const notices = element('div', {
		attributes: {
			'aria-live': 'polite',
			role: 'status',
		},
	})
	shadow.append(
		style,
		element(
			'div',
			{
				class: 'root',
			},
			outlines,
			markers,
			dock,
			surfaces,
			menus,
			notices,
		),
	)
	document.documentElement.append(host)

	const crosshair = new CSSStyleSheet()
	// A frame keeps the pointer to itself: what is around it could not be marked.
	crosshair.replaceSync(
		'*, *::before { cursor: crosshair !important; } iframe { pointer-events: none !important; }',
	)

	let page = NO_PAGE
	/** The address `page` was read for: the app may have navigated since. */
	let pagePath = ''
	let state: ReviewState = {
		rounds: [],
	}
	let place = readPlace()
	let armed = false
	let aim: Element | null = null
	let press: {
		x: number
		y: number
	} | null = null
	let area: Rect | null = null
	let composer: Composer | null = null
	let subject: {
		element: Element | null
		mark: BareMark['mark']
	} | null = null
	let print: Promise<Print> | null = null
	let matches: Rect[] = []
	let returnTo: Element | null = null
	let list: Pick<ListView, 'confirming' | 'drawn' | 'missing'> | null = null
	let listCode: Awaited<ReturnType<typeof loadList>>
	let memory = readListMemory()
	/** Where the last jump arrived: the panel stays off it when it can. */
	let reached: Element | null = null
	let cases: CasesView | null = null
	let createCases: Awaited<ReturnType<typeof loadCases>>['createCases']
	/** One write at a time: a second press would send the same text again. */
	let answering = false
	/** The control that gets the focus once the answer is on screen. */
	let nextFocus: string | undefined
	/** What was being written when the panel closed: it comes back with it. */
	let unsent: Partial<CaseMemory> = {}
	let viewing: string | null = null
	/** The check was opened from the number on the page, not from the list. */
	let viewingAlone = false
	let pulse: Element | null = null
	let jumping = 0
	let located = new Map<string, Element | null>()
	let noticeTimer: ReturnType<typeof setTimeout> | undefined

	const isolation = createIsolation(host, {
		onFrozenKey,
		onFrozenPointer,
		onShortcut,
	})

	let visible = true
	const frames = createFrames({
		onArm: arm,
		onChange: renderBar,
	})
	joinDesign({
		onArm: arm,
		onState: () => {
			renderBar()
			tellDesign('ready')
		},
	})

	/* --- focus and freezing --------------------------------------------- */

	function syncFrozen() {
		isolation.setFrozen(armed || composer !== null)
		const sheets = document.adoptedStyleSheets.filter(
			(sheet) => sheet !== crosshair,
		)
		document.adoptedStyleSheets = armed
			? [
					...sheets,
					crosshair,
				]
			: sheets
	}

	function takeFocus(work: () => void) {
		takeKeys()

		if (document.activeElement !== host) {
			returnTo = document.activeElement
		}

		isolation.silently(work)
	}

	/** With the focus on the other side of a frame, the keys would go there too. */
	function takeKeys() {
		if (document.activeElement instanceof HTMLIFrameElement) {
			document.activeElement.blur()
		}

		if (!document.hasFocus()) {
			window.focus()
		}
	}

	function giveFocusBack() {
		if (document.activeElement !== host) {
			return
		}

		isolation.silently(() => {
			;(shadow.activeElement as HTMLElement | null)?.blur()

			if (returnTo instanceof HTMLElement && returnTo.isConnected) {
				returnTo.focus({
					preventScroll: true,
				})
			}
		})
		returnTo = null
	}

	function notify(message: string, lasting = false) {
		clearTimeout(noticeTimer)
		const close = () => notices.replaceChildren()
		const toast = element(
			'div',
			{
				class: 'surface toast',
			},
			element('span', {}, message),
			element(
				'button',
				{
					attributes: {
						'aria-label': 'Close this message',
						type: 'button',
					},
					class: 'square',
					on: {
						click: close,
					},
				},
				icon('close'),
			),
		)
		notices.replaceChildren(toast)
		const bar = dock.getBoundingClientRect()
		const barRect = dock.firstElementChild?.getBoundingClientRect() ?? bar
		const { height, width } = toast.getBoundingClientRect()
		const above = barRect.top - height - EDGE
		const x = inside(
			barRect.left + barRect.width / 2 - width / 2,
			width,
			window.innerWidth,
		)
		toast.style.left = `${besideList(x, width)}px`
		toast.style.top = `${above >= EDGE ? above : barRect.bottom + EDGE}px`

		if (!lasting) {
			noticeTimer = setTimeout(close, 5000)
		}
	}

	/** Next to the open list when there is room there, so as not to cover it. */
	function besideList(x: number, width: number): number {
		const open = surfaces.querySelector('.list')?.getBoundingClientRect()

		if (!open || x + width <= open.left || x >= open.right) {
			return x
		}

		return (
			[
				open.left - width - EDGE,
				open.right + EDGE,
			].find(
				(spot) => spot >= EDGE && spot + width <= window.innerWidth - EDGE,
			) ?? x
		)
	}

	/* --- bar ------------------------------------------------------------ */

	const position = () => place.position ?? usual

	/**
	 * In the Design, the app in the frame and the page around it have a bar each,
	 * and only one is on view. Whoever is marking keeps theirs until the end.
	 */
	function syncVisible() {
		const next =
			armed || composer !== null || (framedIn()?.shown ?? !frames.yields())

		if (next === visible) {
			return
		}

		visible = next
		host.style.display = visible ? '' : 'none'

		if (visible) {
			relocate()
			renderMarkers()
			void refresh()
		} else {
			notices.replaceChildren()
			closeMenu()
			closePanel()
		}
	}

	function chooseSide(side: Side) {
		if (!framedIn()) {
			frames.show(side)
		} else if (side === 'page') {
			tellDesign('page')
		}
	}

	function renderBar() {
		syncVisible()

		if (composer) {
			dock.replaceChildren()

			return
		}

		const node = createBar(
			{
				armed,
				canFinish: page.can_finish,
				check: page.check,
				folded: place.folded && !armed,
				menuOpen: menus.childElementCount > 0,
				open: page.open,
				panel: cases ? 'cases' : list && !viewingAlone ? 'list' : null,
				position: position(),
				side: framedIn() ? 'app' : frames.side(),
				waitingCases: page.waiting_cases,
			},
			{
				onArm: arm,
				onCases: () => (cases ? closePanel() : void openCases(unsent)),
				onDisarm: disarm,
				onFinish: () => void finish(),
				onFold: fold,
				onList: () => (list ? closePanel() : void openList()),
				onMenu: () => (menus.childElementCount > 0 ? closeMenu() : openMenu()),
				onNote: chooseNote,
				onPage: choosePage,
				onSide: chooseSide,
			},
		)
		const hadFocus = dock.contains(shadow.activeElement)
		const spot = [
			...dock.querySelectorAll('button'),
		].indexOf(shadow.activeElement as HTMLButtonElement)

		dock.replaceChildren(node)

		// Whoever uses the bar by keyboard stays on it after the buttons change.
		if (hadFocus && !armed && !composer) {
			const stops = [
				...dock.querySelectorAll('button'),
			]
			isolation.silently(() => (stops[spot] ?? stops.at(-1))?.focus())
		}

		placeBar()
	}

	function savePlace(change: Partial<Place>) {
		place = {
			...place,
			...change,
		}
		writePlace(place)
	}

	function fold(folded: boolean) {
		closeMenu()
		savePlace({
			folded,
		})
		renderBar()
		renderMarkers()
	}

	function placeBar() {
		const bar = dock.firstElementChild as HTMLElement | null

		if (bar) {
			const spot = spotFor(position(), bar.getBoundingClientRect())
			bar.style.left = `${spot.x}px`
			bar.style.top = `${spot.y}px`
		}

		placeList()
		placeMenu()
	}

	/**
	 * A panel takes the height the bar leaves, on the bar's side. It is read next
	 * to the page: it goes to the other side of a dialog, and of the place someone
	 * was just taken to.
	 */
	function placeList() {
		const node = surfaces.querySelector<HTMLElement>('.list')
		const bar = dock.firstElementChild?.getBoundingClientRect()

		if (node && bar) {
			const below = bar.top + bar.height / 2 < window.innerHeight / 2
			const left = position().endsWith('left')
			node.classList.toggle('left', left)
			node.style.top = `${below ? bar.bottom + EDGE : EDGE}px`
			node.style.bottom = `${below ? EDGE : window.innerHeight - bar.top + EDGE}px`

			if (otherSideIsClear(rectOf(node), reached)) {
				node.classList.toggle('left', !left)
			}
		}
	}

	function placeMenu() {
		const menu = menus.firstElementChild as HTMLElement | null
		const button = dock.querySelector('[data-move]')?.getBoundingClientRect()

		if (menu && button) {
			const { height, width } = menu.getBoundingClientRect()
			const above = button.top - height - EDGE - 4
			menu.style.left = `${inside(button.right - width, width, window.innerWidth)}px`
			menu.style.top = `${above >= EDGE ? above : button.bottom + EDGE + 4}px`
		}
	}

	function openMenu() {
		closePanel()
		notices.replaceChildren()
		const byKeyboard = dock.contains(shadow.activeElement)
		const menu = createPositionMenu(position(), {
			onChoose: (chosen: Position) => {
				savePlace({
					position: chosen,
				})
				closeMenu(byKeyboard)
			},
			onClose: () => closeMenu(byKeyboard),
		})
		menus.replaceChildren(menu)
		renderBar()
		takeFocus(() =>
			menu.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({
				preventScroll: true,
			}),
		)
	}

	function closeMenu(backToBar = false) {
		if (menus.childElementCount === 0) {
			return
		}

		if (!backToBar) {
			giveFocusBack()
		}

		isolation.silently(() => menus.replaceChildren())
		renderBar()

		if (backToBar) {
			isolation.silently(() =>
				dock.querySelector<HTMLElement>('[data-move]')?.focus(),
			)
		}
	}

	/* --- marking -------------------------------------------------------- */

	function arm() {
		if (composer || armed) {
			return
		}

		closeMenu()
		closePanel()
		jumping += 1
		pulse = null
		takeKeys()
		armed = true
		aim = null
		syncFrozen()
		renderBar()
		renderMarkers()
	}

	function disarm() {
		armed = false
		aim = null
		press = null
		area = null
		syncFrozen()
		renderBar()
		renderOutlines()
		renderMarkers()
	}

	/** `Esc` closes the panel wherever the focus is, unless a dialog of the page has it. */
	function closesPanel(event: KeyboardEvent): boolean {
		const [from] = event.composedPath()

		if (
			event.key !== 'Escape' ||
			!(list || cases) ||
			!(from instanceof Element)
		) {
			return false
		}

		if (event.target === host) {
			// What is open there knows what `Esc` does in it.
			if (surfaces.contains(from) || menus.contains(from)) {
				return false
			}

			closePanel()

			return true
		}

		const dialog =
			from === document.body
				? document.querySelector(DIALOG)
				: from.closest(DIALOG)

		if (!dialog) {
			closePanel()
		}

		return false
	}

	function onShortcut(event: KeyboardEvent): boolean {
		if (closesPanel(event)) {
			return true
		}

		if (
			event.code !== 'KeyR' ||
			!event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey
		) {
			return false
		}

		if (!event.repeat && !visible) {
			// The other bar is the one on view: the key was pressed on this side of the frame.
			if (framedIn()) {
				tellDesign('arm')
			} else {
				frames.arm()
			}
		} else if (!event.repeat && !composer) {
			if (armed) {
				disarm()
			} else {
				arm()
			}
		}

		return true
	}

	function onFrozenKey(event: KeyboardEvent) {
		if (!armed) {
			if (event.key === 'Escape' && composer) {
				takeFocus(() => composer?.focus())
			}

			return
		}

		const key = event.key.toLowerCase()

		if (key === 'escape') {
			disarm()
		} else if (key === 'p') {
			choosePage()
		} else if (key === 'n') {
			chooseNote()
		} else if (key === 'l') {
			disarm()
			void openList()
		} else if (key === 'tab') {
			const stops = reachableControls(host)
			const index = aim ? stops.indexOf(aim) : -1
			const next = event.shiftKey
				? index <= 0
					? stops.length - 1
					: index - 1
				: (index + 1) % Math.max(1, stops.length)
			aim = stops[next] ?? null

			if (aim && !visiblePart(aim)) {
				aim.scrollIntoView({
					block: 'center',
				})
			}

			renderOutlines()
		} else if (key === 'arrowup') {
			const parent = aim?.parentElement

			if (parent && parent !== document.body) {
				aim = parent
				renderOutlines()
			}
		} else if (key === 'arrowdown') {
			const child = aim?.firstElementChild

			if (child && !(child instanceof SVGElement)) {
				aim = child
				renderOutlines()
			}
		} else if (key === 'enter' && aim) {
			chooseElement(aim, null)
		}
	}

	function onFrozenPointer(event: PointerEvent) {
		if (!armed) {
			return
		}

		const { clientX, clientY } = event

		if (event.type === 'pointercancel') {
			press = null
			area = null
			renderOutlines()
		} else if (event.type === 'pointerdown') {
			if (event.button === 0) {
				press = {
					x: clientX,
					y: clientY,
				}
			}
		} else if (event.type === 'pointermove') {
			const moved =
				press && Math.hypot(clientX - press.x, clientY - press.y) > DRAG_START

			if (press && (moved || area)) {
				area = {
					height: Math.abs(clientY - press.y),
					width: Math.abs(clientX - press.x),
					x: Math.min(clientX, press.x),
					y: Math.min(clientY, press.y),
				}
				aim = null
			} else if (!press) {
				aim = targetAt(clientX, clientY, host)
			}

			renderOutlines()
		} else if (press) {
			const chosenArea = area
			const chosen = aim ?? targetAt(clientX, clientY, host)
			press = null
			area = null

			if (chosenArea) {
				if (chosenArea.width >= 4 && chosenArea.height >= 4) {
					chooseArea(chosenArea)
				}
			} else if (chosen) {
				chooseElement(chosen, {
					x: clientX,
					y: clientY,
				})
			}
		}
	}

	function chooseElement(
		target: Element,
		click: {
			x: number
			y: number
		} | null,
	) {
		compose(markElement(app, target, click), target)
	}

	function chooseArea(rect: Rect) {
		const mark = markArea(app, rect, host)
		compose(mark, locate(mark)?.element ?? null)
	}

	function choosePage() {
		compose(markPage(app), null)
	}

	function chooseNote() {
		if (composer) {
			return
		}

		closeMenu()
		closePanel()
		compose(generalNote(app), null)
	}

	function compose(mark: BareMark, target: Element | null) {
		const wasArmed = armed
		armed = false
		aim = null
		openComposer(
			{
				comment: '',
				editing: null,
				mark,
				printRatio: Math.min(window.devicePixelRatio || 1, 2),
				scope: {
					type: mark.mark ? 'here' : 'general',
				},
			},
			target,
			wasArmed,
		)

		if (mark.mark) {
			print = photograph()
			// Whoever waits for the screenshot handles the failure on save.
			print.catch(() => null)
		}
	}

	/** The box shows before the screenshot, which keeps the browser busy for a fraction of a second. */
	async function photograph(): Promise<Print> {
		await new Promise((resolve) => {
			setTimeout(resolve, 40)
		})
		const taken = await takePrint()

		if (composer) {
			savePrint(printToText(taken))
		}

		return taken
	}

	function openComposer(
		draft: Draft,
		target: Element | null,
		armAfterwards: boolean,
	) {
		const found: ComponentMatch[] = target ? componentsAt(target) : []
		print = null
		matches = []
		subject = {
			element: target,
			mark: draft.mark.mark,
		}
		const finishWith = (next: boolean) => {
			closeComposer()

			if (next) {
				arm()
			}
		}

		composer = createComposer(draft, found, {
			onCancel: () => finishWith(false),
			onChange: saveDraft,
			onDelete: () => {
				if (draft.editing) {
					const { id, number, round } = draft.editing
					void attempt(async () => {
						await api.remove(round, id)
						finishWith(false)
						notify(`Mark ${number} deleted.`)
					})
				}
			},
			onMatches: (rects) => {
				matches = rects
				renderOutlines()
			},
			onSave: (latest) => void save(latest, () => finishWith(armAfterwards)),
		})
		surfaces.replaceChildren(composer.node)
		composer.refreshMatches()
		syncFrozen()
		saveDraft(draft)
		renderBar()
		renderMarkers()
		renderOutlines()
		composer.place(subjectRect())
		takeFocus(() => composer?.focus())
	}

	function closeComposer() {
		composer = null
		subject = null
		print = null
		matches = []
		clearDraft()
		giveFocusBack()
		surfaces.replaceChildren()
		syncFrozen()
		renderBar()
		renderOutlines()
		void refresh()
	}

	async function attempt(work: () => Promise<void>) {
		composer?.setBusy(true)

		try {
			await work()
		} catch (error) {
			composer?.setBusy(false)
			const message = error instanceof Error ? error.message : String(error)

			if (composer) {
				composer.setError(message)
			} else {
				notify(message, true)
			}
		}
	}

	/** Someone may have scrolled after the screenshot: the equals go back to where they were. */
	function matchesAtPrint(then: Rect | null): Rect[] {
		const now = subjectRect()

		return then && now
			? matches.map((rect) => ({
					...rect,
					x: rect.x + then.x - now.x,
					y: rect.y + then.y - now.y,
				}))
			: matches
	}

	function save(draft: Draft, done: () => void) {
		return attempt(async () => {
			const { comment, editing, mark, scope } = draft

			if (editing) {
				await api.change(editing.round, editing.id, {
					action: 'edit',
					comment,
					scope,
				})
				done()
				notify(`Mark ${editing.number} saved.`)

				return
			}

			const rect = mark.mark?.in_viewport ?? null
			// Without a screenshot the mark still stands: the text and the anchor say what it is about.
			const taken = rect ? await (print ?? takePrint()).catch(() => null) : null
			const saved = await api.create(
				{
					...mark,
					comment,
					scope,
				},
				{
					crop:
						taken && rect && mark.mark?.mode !== 'page'
							? crop(taken, rect)
							: null,
					screen: taken
						? drawMark(
								taken,
								mark.mark?.mode === 'page' ? null : rect,
								scope.type === 'component' ? matchesAtPrint(rect) : [],
							)
						: null,
				},
			)
			done()
			notify(
				rect && !taken
					? `Mark ${saved.mark.number} saved without a screenshot: the browser did not let the page be drawn.`
					: `Mark ${saved.mark.number} saved.`,
			)
		})
	}

	/* --- drawing over the page ------------------------------------------ */

	function outline(rect: Rect, className: string, label?: string): HTMLElement {
		const node = element(
			'div',
			{
				class: `outline ${className}${rect.y < 24 ? ' low' : ''}`,
			},
			label &&
				element(
					'span',
					{
						class: 'tag',
					},
					label,
				),
		)
		node.style.cssText = `left:${rect.x - 3}px;top:${rect.y - 3}px;width:${rect.width + 6}px;height:${rect.height + 6}px`

		return node
	}

	function subjectRect(): Rect | null {
		if (!subject?.mark || subject.mark.mode === 'page') {
			return null
		}

		return subject.element?.isConnected
			? markRect(subject.mark, subject.element)
			: null
	}

	function renderOutlines() {
		const nodes: HTMLElement[] = []

		if (area) {
			nodes.push(outline(area, 'area'))
		} else if (aim?.isConnected) {
			nodes.push(outline(rectOf(aim), '', aimLabel(aim)))
		}

		for (const rect of matches) {
			nodes.push(outline(rect, 'match'))
		}

		const rect = subjectRect()

		if (rect) {
			nodes.push(outline(rect, subject?.mark?.mode === 'area' ? 'area' : ''))
		}

		if (pulse?.isConnected) {
			nodes.push(outline(rectOf(pulse), 'pulse'))
		}

		outlines.replaceChildren(...nodes)
	}

	function aimLabel(target: Element): string {
		return targetLabel({
			element: {
				name: nameOf(target),
				role: roleOf(target),
				text: textOf(target),
			},
			mark: {
				covers: [],
				mode: 'element',
			},
		})
	}

	/** None while the app is between two pages: the new one's are on their way. */
	function onThisPage(): PageEntry[] {
		return pagePath === window.location.pathname ? page.entries : []
	}

	function relocate() {
		located = new Map(
			onThisPage().map((entry) => [
				keyOf(entry),
				locate(entry.mark)?.element ?? null,
			]),
		)
	}

	function renderMarkers() {
		if (place.folded || armed || composer) {
			markers.replaceChildren()

			return
		}

		const taken: Rect[] = []
		markers.replaceChildren(
			...onThisPage().flatMap((entry) => {
				const target = located.get(keyOf(entry))
				const rect = target?.isConnected && markRect(entry.mark.mark, target)
				const part = target && rect ? visiblePart(target, rect) : null

				if (!target || !part || !isUncovered(target, part, host)) {
					return []
				}

				const spot = markerSpot(
					part,
					entry.mark.number > 99 ? 32 : 24,
					taken,
					host,
				)
				taken.push(spot)
				const { mark } = entry
				const resolved = mark.status === 'resolved'
				const node = element(
					'button',
					{
						attributes: {
							'aria-label': `Mark ${mark.number}: ${mark.comment}`,
							title: mark.comment,
							type: 'button',
						},
						class: `marker${resolved ? ' resolved' : ''}`,
						on: {
							click: () => void (resolved ? view(entry) : edit(entry)),
						},
					},
					String(mark.number),
				)
				node.style.left = `${spot.x}px`
				node.style.top = `${spot.y}px`

				return [
					node,
				]
			}),
		)
	}

	/* --- list, check and jump ------------------------------------------- */

	/** The whole record of a mark, read when someone opens it. */
	async function entryOf(key: string): Promise<Entry> {
		state = await api.rounds()
		const entry = entriesOf(state).find((item) => keyOf(item) === key)

		if (!entry) {
			throw new Error('This mark was deleted.')
		}

		return entry
	}

	function saveMemory(change: Partial<ListMemory>) {
		memory = {
			...memory,
			...change,
		}
		writeListMemory(memory)
	}

	const forgetText = (name: string) =>
		saveMemory({
			texts: Object.fromEntries(
				Object.entries(memory.texts).filter(([key]) => key !== name),
			),
		})

	/** The filter it had, while there is something in it; else the first with work to do. */
	function filterFor(current: string | undefined): keyof typeof FILTERS {
		const entries = entriesOf(state)
		const has = (filter: keyof typeof FILTERS) =>
			entries.some(({ mark }) => FILTERS[filter](mark))
		const filter =
			memory.filter && has(memory.filter)
				? memory.filter
				: has('check')
					? 'check'
					: has('open')
						? 'open'
						: 'all'
		const wanted = entries.find((entry) => keyOf(entry) === current)

		return wanted && !FILTERS[filter](wanted.mark) ? 'all' : filter
	}

	function openList(change: { current?: string; missing?: string } = {}) {
		closeMenu()

		return attempt(async () => {
			const [code, rounds] = await Promise.all([
				loadList(),
				api.rounds(),
			])
			state = rounds
			listCode = code

			if (composer || armed) {
				return
			}

			notices.replaceChildren()
			closePanel()
			list = {
				confirming: null,
				drawn: new Map(),
				missing: change.missing ?? null,
			}
			saveMemory({
				current: change.current ?? memory.current,
				filter: filterFor(change.current),
				open: true,
			})
			renderList()
			renderBar()
			const node = surfaces.querySelector<HTMLElement>('.list')
			node?.classList.add('enter')
			takeFocus(() =>
				node?.focus({
					preventScroll: true,
				}),
			)
			showCurrent(memory.scroll)
		})
	}

	/** Back where the list was, with the current mark in sight. */
	function showCurrent(scroll?: number) {
		const box = surfaces.querySelector('.list .scroll')
		const card = box?.querySelector('.focused')

		if (box && scroll !== undefined) {
			box.scrollTop = scroll
		}

		if (!box || !card) {
			return
		}

		const { bottom, top } = card.getBoundingClientRect()
		const view = box.getBoundingClientRect()

		if (top < view.top + 40 || bottom > view.bottom) {
			card.scrollIntoView({
				block: 'center',
			})
		}

		takeFocus(() =>
			card.querySelector<HTMLElement>('button:not([tabindex="-1"])')?.focus({
				preventScroll: true,
			}),
		)
	}

	function closePanel() {
		const scroll = surfaces.querySelector('.scroll')?.scrollTop ?? 0

		if (cases) {
			const { adding, expanded, focused, scope, writing } = cases
			unsent = {
				adding,
				expanded,
				focused,
				scope,
				scroll,
				writing,
			}
			writeCaseMemory(null)
		}

		if (list && !viewingAlone) {
			saveMemory({
				open: false,
				scroll,
			})
		}

		if (list || cases) {
			cases = null
			list = null
			viewing = null
			viewingAlone = false
			reached = null
			giveFocusBack()
			surfaces.replaceChildren()
			renderBar()
		}
	}

	const listHooks: ListHooks = {
		onClose: closePanel,
		onCompare: (entry) => void view(entry),
		onDelete: (entry, confirmed) => {
			const key = keyOf(entry)

			if (!confirmed) {
				changeList(
					{
						confirming: confirmed === null ? null : key,
					},
					`delete:${key}`,
				)

				return
			}

			void attempt(async () => {
				await api.remove(entry.round, entry.mark.id)
				notify(`Mark ${entry.mark.number} deleted.`)
				await refresh()
			})
		},
		onEdit: (entry) => void edit(entry),
		onFilter: (filter) =>
			searchList({
				filter,
			}),
		onJump: jump,
		onReply: (entry) => {
			const name = `reply:${keyOf(entry)}`
			const comment = memory.texts[name]?.trim()

			if (comment) {
				void attempt(async () => {
					await api.change(entry.round, entry.mark.id, {
						action: 'reply',
						comment,
					})
					forgetText(name)
					notify(`Reply to mark ${entry.mark.number} saved.`)
					await refresh()
				})
			}
		},
		onSearch: (query) =>
			searchList({
				query,
			}),
		onText: (name, text) =>
			saveMemory({
				texts: {
					...memory.texts,
					[name]: text,
				},
			}),
		onToggle: (entry) => {
			const key = keyOf(entry)
			const { toggled } = memory
			saveMemory({
				toggled: toggled.includes(key)
					? toggled.filter((other) => other !== key)
					: [
							...toggled,
							key,
						],
			})
			changeList({})
		},
	}

	function changeList(
		change: Partial<NonNullable<typeof list>>,
		focus?: string,
	) {
		if (list) {
			list = {
				...list,
				confirming: null,
				...change,
			}
			renderList(focus)
		}
	}

	/** Other marks on view: from the top. */
	function searchList(change: Partial<Pick<ListMemory, 'filter' | 'query'>>) {
		saveMemory(change)
		const field = surfaces.querySelector<HTMLInputElement>('.search input')

		if (field && field.value !== memory.query) {
			field.value = memory.query
		}

		changeList({})
		surfaces.querySelector('.list .scroll')?.scrollTo(0, 0)
	}

	function renderList(focus?: string) {
		if (!list || composer) {
			return
		}

		const { createList, fillList } = listCode
		const { current, filter, query, texts, toggled } = memory
		const listView: ListView = {
			...list,
			current,
			filter: filter ?? 'all',
			here: {
				app,
				path: window.location.pathname,
			},
			query,
			state,
			texts,
			toggled,
		}
		const shown = surfaces.querySelector<HTMLElement>('.list:not(.cases)')
		const node = shown ?? createList(listView, listHooks)
		const viewed = viewing
			? entriesOf(state).find((entry) => keyOf(entry) === viewing)
			: undefined
		// Whoever is writing why they reopen keeps the text when the disk changes.
		const viewer = surfaces.querySelector<HTMLElement>('.viewer')

		redraw(
			node,
			() => {
				if (shown) {
					fillList(shown, listView, listHooks)
				} else {
					surfaces.replaceChildren(node)
				}

				if (!viewed || viewer?.dataset.key !== viewing) {
					viewer?.remove()
					surfaces.querySelector('.veil')?.remove()

					if (viewed) {
						surfaces.append(...viewerOf(viewed))
					}
				}
			},
			focus,
		)
	}

	/** Puts the new panel in the place of the old one, with its scroll and focus. */
	function redraw(node: HTMLElement, put: () => void, focus?: string) {
		const scrolled = surfaces.querySelector('.scroll')?.scrollTop ?? 0
		const active = shadow.activeElement
		// Taken before the swap: it drops the focus, and the page is not who had it.
		const move = active ? isolation.silently : takeFocus
		const inPanel = surfaces.querySelector('.list')?.contains(active)
		const focusedKey = focus ?? active?.getAttribute('data-key')
		const caret =
			active instanceof HTMLTextAreaElement
				? ([
						active.selectionStart,
						active.selectionEnd,
					] as const)
				: null
		put()
		placeList()
		const scroll = node.querySelector('.scroll')

		if (scroll) {
			scroll.scrollTop = scrolled
		}

		if (focus || inPanel) {
			const target =
				(focusedKey &&
					node.querySelector<HTMLElement>(
						`[data-key="${CSS.escape(focusedKey)}"]`,
					)) ||
				node
			move(() =>
				target.focus({
					preventScroll: true,
				}),
			)

			if (caret && !focus && target instanceof HTMLTextAreaElement) {
				target.setSelectionRange(...caret)
			}

			if (focus) {
				target.scrollIntoView({
					block: 'nearest',
				})
			}
		}
	}

	/* --- cases ---------------------------------------------------------- */

	const readCases = () => api.cases(app, window.location.pathname)

	function openCases(change: Partial<CaseMemory> = {}) {
		closeMenu()

		return attempt(async () => {
			const [code, casesState] = await Promise.all([
				loadCases(),
				readCases(),
			])

			if (composer || armed) {
				return
			}

			createCases = code.createCases
			notices.replaceChildren()
			closePanel()
			cases = {
				...NEW_MEMORY,
				...change,
				app,
				confirming: null,
				state: casesState,
			}
			const { focused } = cases
			const reached = casesState.files
				.flatMap(({ cases: entries, file }) =>
					entries.map((entry) => ({
						entry,
						file,
					})),
				)
				.find(({ entry, file }) => caseKeyOf(file, entry.id) === focused)

			if (reached && !reached.entry.on_screen) {
				cases.scope = 'project'
			}

			if (reached?.entry.kind === 'default') {
				cases.expanded = [
					...cases.expanded,
					reached.file,
				]
			}

			renderCases()
			renderBar()
			const node = surfaces.querySelector<HTMLElement>('.cases')
			node?.classList.add('enter')
			takeFocus(() =>
				node?.focus({
					preventScroll: true,
				}),
			)

			if (change.scroll === undefined) {
				node?.querySelector('.focused')?.scrollIntoView({
					block: 'center',
				})
			} else {
				node?.querySelector('.scroll')?.scrollTo(0, change.scroll)
			}
		})
	}

	function changeCases(change: Partial<CasesView>) {
		if (cases) {
			cases = {
				...cases,
				confirming: null,
				...change,
			}
			const { adding, expanded, focused, scope, writing } = cases
			writeCaseMemory({
				adding,
				expanded,
				focused,
				scope,
				writing,
			})
		}
	}

	/** Writes an answer, then shows what the file says now: also after a refusal. */
	function writeCase(
		work: () => Promise<unknown>,
		done: Partial<CasesView>,
		focus?: string,
	) {
		if (answering) {
			return
		}

		answering = true
		void attempt(async () => {
			try {
				await work()
				changeCases(done)
				nextFocus = focus
			} finally {
				answering = false
				await refresh()
			}
		})
	}

	const casesHooks: CasesHooks = {
		onAdd: (file, text) =>
			writeCase(
				() =>
					api.addCase(file, {
						path: window.location.pathname,
						text,
					}),
				{
					adding: null,
				},
				'add',
			),
		onAnswer: (file, id, change) =>
			writeCase(
				() => api.answerCase(file, id, change),
				cases?.writing?.key === caseKeyOf(file, id)
					? {
							writing: null,
						}
					: {},
				change.answer === 'wrong' ? `wrong:${caseKeyOf(file, id)}` : undefined,
			),
		onChange: (change, focus) => {
			changeCases(change)
			renderCases(focus)
		},
		onClose: closePanel,
		onDelete: (file, id) =>
			writeCase(() => api.removeCase(file, id), {}, 'add'),
		onOpen: (address, key) => {
			changeCases({
				focused: key,
			})

			if (goTo(address, key)) {
				forgetJump()
				renderCases()
				notify('You are already there.')
			}
		},
		onType: changeCases,
	}

	function renderCases(focus = nextFocus) {
		if (!cases || composer) {
			return
		}

		nextFocus = undefined

		changeCases({
			confirming: cases.confirming,
		})
		const node = createCases(cases, casesHooks)
		redraw(node, () => surfaces.replaceChildren(node), focus)
	}

	function viewerOf(entry: Entry): HTMLElement[] {
		const { mark, round } = entry
		const close = () => {
			if (viewingAlone) {
				closePanel()

				return
			}

			viewing = null
			surfaces.querySelector('.viewer')?.remove()
			surfaces.querySelector('.veil')?.remove()
			isolation.silently(() =>
				surfaces.querySelector<HTMLElement>('.list')?.focus({
					preventScroll: true,
				}),
			)
		}
		const name = `reopen:${keyOf(entry)}`
		const node = listCode.createViewer(entry, memory.texts[name] ?? '', {
			onApprove: () =>
				void attempt(async () => {
					await api.change(round, mark.id, {
						action: 'approve',
					})
					close()
					notify(`Mark ${mark.number} approved.`)
					await refresh()
				}),
			onClose: close,
			onReopen: (comment) =>
				void attempt(async () => {
					await api.change(round, mark.id, {
						action: 'reopen',
						comment,
					})
					forgetText(name)
					close()
					notify(`Mark ${mark.number} reopened.`)
					await refresh()
				}),
			onText: (text) => listHooks.onText(name, text),
		})
		node.dataset.key = keyOf(entry)

		return [
			element('div', {
				class: 'veil',
				on: {
					click: close,
				},
			}),
			node,
		]
	}

	function view(entry: PageEntry) {
		closeMenu()

		return attempt(async () => {
			const key = keyOf(entry)
			const [code] = await Promise.all([
				loadList(),
				entryOf(key),
			])
			listCode = code

			if (composer || armed) {
				return
			}

			notices.replaceChildren()

			if (cases) {
				closePanel()
			}

			viewing = key
			viewingAlone ||= !list
			list ??= {
				confirming: null,
				drawn: new Map(),
				missing: null,
			}
			saveMemory({
				current: key,
			})
			renderList()
			takeFocus(() =>
				surfaces.querySelector<HTMLElement>('.viewer')?.focus({
					preventScroll: true,
				}),
			)
		})
	}

	function edit(entry: PageEntry) {
		closeMenu()

		return attempt(async () => {
			const key = keyOf(entry)
			const { mark, round } = await entryOf(key)

			if (composer || armed) {
				return
			}

			saveMemory({
				current: key,
			})
			closePanel()
			openComposer(
				{
					comment: mark.comment,
					editing: {
						id: mark.id,
						number: mark.number,
						round,
					},
					mark,
					printRatio: 1,
					scope: mark.scope,
				},
				located.get(key) ?? locate(mark)?.element ?? null,
				false,
			)
		})
	}

	/** The list stays open on the way: the next mark is a press away. */
	function jump(entry: Entry) {
		const key = keyOf(entry)
		saveMemory({
			current: key,
			scroll: surfaces.querySelector('.list .scroll')?.scrollTop ?? 0,
		})
		changeList({
			missing: null,
		})

		if (window.innerWidth <= NARROW) {
			closePanel()
		}

		if (goTo(entry.mark.url, key)) {
			void arrive(key)
		}
	}

	async function arrive(key: string) {
		if (isCaseKey(key)) {
			forgetJump()
			await openCases({
				...readCaseMemory(),
				focused: key,
			})

			return
		}

		const entry = await entryOf(key).catch(() => null)

		if (!entry) {
			forgetJump()
			await openList()

			return
		}

		jumping += 1
		const attemptId = jumping
		const isCancelled = () => jumping !== attemptId

		if (!list && window.innerWidth > NARROW) {
			await openList({
				current: key,
			})
		}

		const arrival = await arriveAt(entry.mark, isCancelled)
		forgetJump()

		if (arrival.type === 'missing') {
			const missing =
				'This place is not on the screen now: it may have changed, or something has to be opened first. The screenshot shows how it was.'

			if (list) {
				changeList({
					missing,
				})
				showCurrent()
			} else {
				await openList({
					current: key,
					missing,
				})
			}
		} else if (arrival.type === 'found') {
			pulse = arrival.element
			reached = arrival.element
			placeList()
			relocate()
			renderMarkers()
			renderOutlines()
			setTimeout(() => {
				if (!isCancelled()) {
					pulse = null
					renderOutlines()
				}
			}, PULSE_MS)
		}
	}

	async function finish() {
		await attempt(async () => {
			const { marks } = await api.finish()
			await refresh()
			notify(
				`Round closed with ${marksCount(marks).toLowerCase()}. Tell your agent it is ready.`,
				true,
			)
		})
	}

	/* --- following the page and the disk --------------------------------- */

	let lastState = ''
	let askedPath = ''

	/** Reads the page's marks again, and the rounds when they are on screen. */
	async function refresh() {
		const path = window.location.pathname
		askedPath = path

		try {
			const [nextPage, nextState, nextCases] = await Promise.all([
				api.page(app, path),
				list ? api.rounds() : null,
				cases ? readCases() : null,
			])
			const text = JSON.stringify([
				path,
				nextPage,
				nextState,
				nextCases,
			])

			// The app navigated meanwhile: the answer for the new page is on its way.
			if (text === lastState || path !== window.location.pathname) {
				return
			}

			lastState = text
			tellConflicts(page.conflicts, nextPage.conflicts)
			page = nextPage
			pagePath = path
			state = nextState ?? state

			if (cases && nextCases) {
				cases = {
					...cases,
					state: nextCases,
				}
			}
		} catch {
			return
		}

		relocate()
		renderBar()
		renderMarkers()
		renderList()
		renderCases()
	}

	/** A mark that is out is easy to miss: it is said once, wherever the person is. */
	function tellConflicts(before: string[], now: string[]) {
		if (before.join() === now.join()) {
			return
		}

		if (now.length > 0) {
			notify(conflictsLabel(now), true)
		} else {
			notify('The merge conflict is solved.')
		}
	}

	let frame = 0

	function follow() {
		if (frame) {
			return
		}

		frame = requestAnimationFrame(() => {
			frame = 0
			renderMarkers()

			if (composer) {
				composer.refreshMatches()
			}

			renderOutlines()
		})
	}

	let scan: ReturnType<typeof setTimeout> | undefined
	let pace = 250

	/** The page changed: looks for each mark again, with a pause when that is expensive. */
	function rescan() {
		if (scan) {
			return
		}

		scan = setTimeout(() => {
			scan = undefined
			const began = performance.now()
			host.dataset.theme = pageTheme()
			frames.update()
			relocate()
			placeBar()
			follow()

			if (askedPath !== window.location.pathname) {
				void refresh()
			}

			pace = Math.max(250, (performance.now() - began) * 12)
		}, pace)
	}

	new MutationObserver(rescan).observe(document.body, {
		attributeFilter: [
			'aria-hidden',
			'class',
			'data-open',
			FRAME,
			'hidden',
			'open',
			'style',
		],
		attributes: true,
		characterData: true,
		childList: true,
		subtree: true,
	})
	new MutationObserver(rescan).observe(document.documentElement, {
		attributeFilter: [
			'class',
			'data-theme',
			'style',
		],
		attributes: true,
	})
	matchMedia('(prefers-color-scheme: dark)').addEventListener('change', rescan)
	window.addEventListener('scroll', follow, {
		capture: true,
		passive: true,
	})
	window.addEventListener(
		'pointerdown',
		(event) => {
			if (event.target !== host) {
				closeMenu()
			}
		},
		{
			capture: true,
			passive: true,
		},
	)
	// While marking, the page is frozen and no press gets here.
	window.addEventListener(
		'click',
		(event) => {
			if (event.isTrusted && event.target !== host) {
				closePanel()
			}
		},
		{
			capture: true,
			passive: true,
		},
	)
	window.addEventListener('resize', () => {
		placeBar()
		composer?.place(subjectRect())
		follow()
	})
	window.addEventListener('focus', (event) => {
		if (event.target === window) {
			void refresh()
		}
	})

	host.dataset.theme = pageTheme()
	frames.update()
	renderBar()

	async function resume() {
		await refresh()
		void onDiskChange(() => void refresh())
		const draft = readDraft()
		const key = pendingJump()
		const caseMemory = readCaseMemory()

		if (draft || key || caseMemory || memory.open) {
			// What was open here comes back: the bar is this one, not the frame's.
			frames.show('page')
		}

		if (draft) {
			forgetJump()
			await resumeDraft(draft)

			return
		}

		if (key) {
			await arrive(key)
		} else if (caseMemory) {
			await openCases(caseMemory)
		} else if (memory.open) {
			await openList()
		}
	}

	/** After a reload, the comment comes back as it was; the place, if it is still there. */
	async function resumeDraft(draft: Draft) {
		openComposer(draft, locate(draft.mark)?.element ?? null, false)

		const photo = readPrint()

		if (photo) {
			print = printFromText(photo, draft.printRatio)
			print.catch(() => null)
		}

		for (let tries = 0; tries < 25 && draft.mark.element; tries += 1) {
			const found = locate(draft.mark)?.element

			if (found && composer) {
				const typed = composer.draft()

				if (subject?.element !== found) {
					const taken = print
					openComposer(typed, found, false)
					print = taken
				}

				return
			}

			await new Promise((resolve) => {
				setTimeout(resolve, 200)
			})

			if (!composer) {
				return
			}
		}
	}

	void resume()
}

start()
