import { defineConfig } from 'vite'

/**
 * The bar, as the browser gets it. `tsc` builds the plugin and the schemas; this
 * bundles and minifies the client ahead of time, so the dev server of an app
 * only reads files. The capture library stays in a chunk of its own.
 */
export default defineConfig({
	base: './',
	build: {
		emptyOutDir: true,
		license: {
			fileName: 'LICENSES.md',
		},
		modulePreload: false,
		outDir: 'dist/client',
		rolldownOptions: {
			input: {
				client: 'src/client/client.ts',
				gate: 'src/client/gate.ts',
			},
			output: {
				chunkFileNames: '[name].js',
				entryFileNames: '[name].js',
			},
		},
		target: 'es2022',
	},
	publicDir: false,
})
