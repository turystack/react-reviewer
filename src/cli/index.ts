#!/usr/bin/env node
import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { convert } from './convert.js'
import { dropScreenshots } from './drop-screenshots.js'

import { createPerson, personFrom } from '../server/person.js'

const HELP = `react-reviewer <command>

  convert [folder]            Turns the records of earlier versions, one list per
                              round, into a file per mark, with the screenshots in
                              WebP. The folder is .review when not said. The old
                              one is kept next to it. Stop the dev servers first.
    --author <name>           Who made those marks. Your name in git when not said.

  drop-screenshots <folder>   Deletes the screenshots of one round where every mark
                              was approved. The records stay.

  --dry-run                   Does everything but change the folder.
`

async function main() {
	const { positionals, values } = parseArgs({
		allowPositionals: true,
		options: {
			author: {
				type: 'string',
			},
			'dry-run': {
				default: false,
				type: 'boolean',
			},
			help: {
				default: false,
				short: 'h',
				type: 'boolean',
			},
		},
	})
	const [command, folder, ...others] = positionals
	const say = (line: string) => console.log(line)
	const isKnown =
		others.length === 0 &&
		(command === 'convert' || (command === 'drop-screenshots' && folder))

	if (values.help || !isKnown) {
		say(HELP)
		process.exitCode = values.help ? 0 : 1

		return
	}

	const directory = resolve(folder ?? '.review')

	if (!(await stat(directory).catch(() => null))?.isDirectory()) {
		throw new Error(`There is no folder ${directory}.`)
	}

	if (command === 'convert') {
		const author = values.author
			? personFrom(values.author)
			: await createPerson(directory)()
		say(`The marks will say they are from ${author}.`)
		await convert({
			author,
			directory,
			dryRun: values['dry-run'],
			say,
		})
	} else {
		await dropScreenshots({
			directory,
			dryRun: values['dry-run'],
			say,
		})
	}
}

main().catch((error) => {
	console.error(error instanceof Error ? error.message : String(error))
	process.exitCode = 1
})
