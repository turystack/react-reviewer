// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { type Said, talkAbout, talkOf } from './talk.js'

type Talk = Parameters<typeof talkAbout>[0]

beforeEach(() => {
	vi.useFakeTimers({
		now: new Date(2026, 11, 23, 9),
		toFake: [
			'Date',
		],
	})
})

afterEach(() => {
	vi.useRealTimers()
})

const about = (change: Partial<Talk>) =>
	talkAbout({
		messages: [],
		previous_resolutions: [],
		resolution: null,
		...change,
	} as Talk).map(({ text }) => text)

const linesOf = (said: Said[]) =>
	[
		...(talkOf(said)?.querySelectorAll('.say') ?? []),
	].map((line) => [
		line.className,
		line.querySelector('b')?.textContent,
		line.querySelector('.small')?.textContent,
		line.querySelector('p')?.textContent,
	])

it('what has no date comes first, in the order it was written, except the last word', () => {
	expect(
		about({
			messages: [
				{
					author: 'owner',
					created_at: '2026-12-22T12:00:00Z',
					text: 'dated',
				},
				{
					author: 'owner',
					text: 'one',
				},
				{
					author: 'agent',
					text: 'two',
				},
			],
			resolution: {
				screens: [],
				summary: 'the last',
			},
		}),
	).toEqual([
		'one',
		'two',
		'dated',
		'the last',
	])
})

it('an earlier attempt without a date is not the last word', () => {
	expect(
		about({
			messages: [
				{
					author: 'owner',
					created_at: '2026-12-22T12:00:00Z',
					text: 'Still tight',
				},
			],
			previous_resolutions: [
				{
					screens: [],
					summary: 'Closer',
				},
			],
		}),
	).toEqual([
		'Closer',
		'Still tight',
	])
})

it('says who and when: the name in git, "You" without one, or the agent', () => {
	expect(
		linesOf([
			{
				at: new Date(2026, 11, 22, 15).toISOString(),
				name: 'Ana Lopes',
				text: 'Too tight',
				who: 'person',
			},
			{
				text: 'Still tight',
				who: 'person',
			},
			{
				text: 'Which one?',
				who: 'agent',
			},
			{
				text: 'Closer',
				title: 'What was done',
				who: 'agent',
			},
		]),
	).toEqual([
		[
			'say person',
			'Ana Lopes',
			'Yesterday',
			'Too tight',
		],
		[
			'say person',
			'You',
			undefined,
			'Still tight',
		],
		[
			'say agent',
			'Agent',
			undefined,
			'Which one?',
		],
		[
			'say agent',
			'What was done',
			undefined,
			'Closer',
		],
	])
})

it('takes no room when nothing was said', () => {
	expect(talkOf([])).toBeNull()
})
