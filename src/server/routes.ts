import type { IncomingMessage, ServerResponse } from 'node:http'

import { z } from 'zod'

import { type CaseStore, casesStateOf } from './case-store.js'
import { ReviewError } from './disk.js'
import { pageStateOf } from './page-state.js'
import type { ReviewStore, Screenshot } from './store.js'

import { CaseChangeSchema, NewCaseSchema } from '../case-schema.js'
import { LOCAL_HOST } from '../local.js'
import { MarkChangeSchema, type NewMark, NewMarkSchema } from '../schema.js'

/** What a mark may weigh, with its screenshots. */
export const BODY_LIMIT = 24 * 1024 * 1024
const IMAGE_URL = /^data:image\/(png|webp);base64,/u

const CreateSchema = z.object({
	mark: NewMarkSchema,
	screenshots: z.object({
		crop: z.string().nullable(),
		screen: z.string().nullable(),
	}),
})

function hostnameOf(host: string | undefined): string | null {
	try {
		return host ? new URL(`http://${host}`).hostname : null
	} catch {
		return null
	}
}

function single(value: string | string[] | undefined): string | undefined {
	return Array.isArray(value) ? value[0] : value
}

/**
 * Only the page itself, open on localhost, talks to these routes. The host name
 * is checked too: an outside site that resolves to 127.0.0.1 arrives under its
 * own name.
 */
export function refusalOf(request: IncomingMessage): string | null {
	const host = request.headers.host
	const hostname = hostnameOf(host)

	if (!hostname || !LOCAL_HOST.test(hostname)) {
		return 'Only works on localhost.'
	}

	const site = single(request.headers['sec-fetch-site'])

	if (site && site !== 'same-origin' && site !== 'none') {
		return 'Request from another origin.'
	}

	const origin = request.headers.origin
	const reads = request.method === 'GET' || request.method === 'HEAD'

	if (!origin) {
		return reads ? null : 'Request without an origin.'
	}

	try {
		const { host: originHost, hostname: originName } = new URL(origin)

		return originHost === host && LOCAL_HOST.test(originName)
			? null
			: 'Request from another origin.'
	} catch {
		return 'Request from another origin.'
	}
}

async function readBody(request: IncomingMessage): Promise<unknown> {
	if (
		!single(request.headers['content-type'])?.startsWith('application/json')
	) {
		throw new ReviewError(415, 'The body must be JSON.')
	}

	const chunks: Buffer[] = []
	let size = 0

	for await (const chunk of request as AsyncIterable<Buffer>) {
		size += chunk.length

		if (size > BODY_LIMIT) {
			throw new ReviewError(413, 'The screenshot is too large to save.')
		}

		chunks.push(chunk)
	}

	try {
		return JSON.parse(Buffer.concat(chunks).toString('utf8'))
	} catch {
		throw new ReviewError(400, 'The body is not valid JSON.')
	}
}

function validated<T>(schema: z.ZodType<T>, value: unknown): T {
	const parsed = schema.safeParse(value)

	if (!parsed.success) {
		const issue = parsed.error.issues[0]

		throw new ReviewError(
			400,
			`Invalid record at ${issue?.path.join('.') || 'body'}: ${issue?.message ?? ''}`,
		)
	}

	return parsed.data
}

/** What the first bytes say it is, whatever its name or address say. */
function imageTypeOf(content: Buffer): Screenshot['type'] | null {
	const start = content.toString('latin1', 0, 12)

	return start.startsWith('\x89PNG\r\n\x1a\n')
		? 'png'
		: /^RIFF[\s\S]{4}WEBP$/u.test(start)
			? 'webp'
			: null
}

/** WebP, or PNG from a browser that cannot write it. */
function imageOf(dataUrl: string | null): Screenshot | null {
	if (dataUrl === null) {
		return null
	}

	const [prefix = '', declared] = IMAGE_URL.exec(dataUrl) ?? []
	const content = Buffer.from(dataUrl.slice(prefix.length), 'base64')
	const type = imageTypeOf(content)

	if (!type || type !== declared) {
		throw new ReviewError(400, 'The screenshot must be a WebP or a PNG.')
	}

	return {
		content,
		type,
	}
}

function sendJson(response: ServerResponse, status: number, body: unknown) {
	response.statusCode = status
	response.setHeader('Cache-Control', 'no-store')
	response.setHeader('Content-Type', 'application/json; charset=utf-8')
	response.end(JSON.stringify(body))
}

type Options = {
	cases: CaseStore
	/** The bar's own files, by name; null when there is no such file. */
	clientFile: (name: string) => Promise<Buffer | null>
	/** Turns a module's address into its file's path from the workspace root, null when there is no telling. */
	sourceFile: (address: string) => Promise<string | null>
	store: ReviewStore
}

async function withSourceFiles(
	mark: NewMark,
	sourceFile: Options['sourceFile'],
): Promise<NewMark> {
	const files: Record<string, string> = {}

	for (const [name, address] of Object.entries(mark.component_files)) {
		const file = await sourceFile(address)

		if (file) {
			files[name] = file
		}
	}

	return {
		...mark,
		component_files: files,
	}
}

function segmentsOf(path: string): string[] {
	try {
		return path.split('/').filter(Boolean).map(decodeURIComponent)
	} catch {
		throw new ReviewError(400, 'This address is not valid.')
	}
}

async function handle(
	request: IncomingMessage,
	response: ServerResponse,
	{ cases, clientFile, sourceFile, store }: Options,
) {
	const [path = '', query = ''] = (request.url ?? '').split('?')
	const segments = segmentsOf(path)
	const [area, round = '', item = ''] = segments
	const asked = new URLSearchParams(query)
	const screen = [
		asked.get('app') ?? '',
		asked.get('path') ?? '',
	] as const
	const route = `${request.method} ${area ?? ''}/${segments.length}`

	switch (route) {
		case 'GET client/2': {
			const code = await clientFile(round)

			if (!code) {
				throw new ReviewError(404, 'Unknown file.')
			}

			response.setHeader('Cache-Control', 'no-cache')
			response.setHeader('Content-Type', 'text/javascript; charset=utf-8')
			response.end(code)

			return
		}
		case 'GET page/1':
			sendJson(
				response,
				200,
				pageStateOf(await store.read(), await cases.read(), ...screen),
			)

			return
		case 'GET cases/1':
			sendJson(response, 200, casesStateOf(await cases.read(), ...screen))

			return
		case 'POST cases/2':
			sendJson(
				response,
				201,
				await cases.add(
					round,
					validated(NewCaseSchema, await readBody(request)),
				),
			)

			return
		case 'PATCH cases/3':
			sendJson(
				response,
				200,
				await cases.answer(
					round,
					item,
					validated(CaseChangeSchema, await readBody(request)),
				),
			)

			return
		case 'DELETE cases/3':
			await cases.remove(round, item)
			sendJson(response, 200, {})

			return
		case 'GET rounds/1':
			sendJson(response, 200, await store.read())

			return
		case 'GET files/3': {
			const content = await store.screenshot(round, item)
			response.setHeader('Cache-Control', 'no-cache')
			response.setHeader(
				'Content-Type',
				`image/${item.split('.').at(-1)?.replace('jpg', 'jpeg')}`,
			)
			response.setHeader('X-Content-Type-Options', 'nosniff')
			response.end(content)

			return
		}
		case 'POST marks/1': {
			const body = validated(CreateSchema, await readBody(request))
			sendJson(
				response,
				201,
				await store.create(await withSourceFiles(body.mark, sourceFile), {
					crop: imageOf(body.screenshots.crop),
					screen: imageOf(body.screenshots.screen),
				}),
			)

			return
		}
		case 'PATCH marks/3':
			sendJson(
				response,
				200,
				await store.change(
					round,
					item,
					validated(MarkChangeSchema, await readBody(request)),
				),
			)

			return
		case 'DELETE marks/3':
			await store.remove(round, item)
			sendJson(response, 200, {})

			return
		case 'POST finish/1':
			sendJson(response, 200, await store.finish())

			return
		default:
			throw new ReviewError(404, 'Unknown route.')
	}
}

export function createReviewRoutes(options: Options) {
	return async (request: IncomingMessage, response: ServerResponse) => {
		const refusal = refusalOf(request)

		if (refusal) {
			sendJson(response, 403, {
				message: refusal,
			})

			return
		}

		try {
			await handle(request, response, options)
		} catch (error) {
			const known = error instanceof ReviewError

			sendJson(response, known ? error.status : 500, {
				message: known
					? error.message
					: `Could not save: ${error instanceof Error ? error.message : String(error)}`,
			})
		}
	}
}
