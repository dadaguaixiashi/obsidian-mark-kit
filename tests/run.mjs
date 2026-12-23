import esbuild from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const testsDir = dirname(fileURLToPath(import.meta.url));
const projectDir = dirname(testsDir);
const bundleDir = mkdtempSync(join(tmpdir(), 'mark-kit-tests-'));

const obsidianStubPlugin = {
	name: 'obsidian-stub',
	setup(build) {
		build.onResolve({ filter: /^obsidian$/ }, () => ({
			path: 'obsidian',
			namespace: 'obsidian-stub',
		}));
		build.onLoad({ filter: /.*/, namespace: 'obsidian-stub' }, () => ({
			contents: `
				export class TFile {}
				export class Notice {}
				export const moment = { locale: () => 'en' };
			`,
			loader: 'js',
		}));
	},
};

const modules = [
	'ai-annotate',
	'custom-styles',
	'edit-ops',
	'parser',
	'semantic-block',
	'semantic-sync',
	'vocabulary',
];

try {
	await esbuild.build({
		absWorkingDir: projectDir,
		entryPoints: modules.map((name) => join('src', `${name}.ts`)),
		outdir: bundleDir,
		bundle: true,
		format: 'esm',
		target: 'es2021',
		outExtension: { '.js': '.mjs' },
		plugins: [obsidianStubPlugin],
		logLevel: 'silent',
	});

	const testFiles = readdirSync(testsDir)
		.filter((file) => file.endsWith('.test.mjs'))
		.sort()
		.map((file) => join(testsDir, file));

	const result = spawnSync(process.execPath, ['--test', ...testFiles], {
		stdio: 'inherit',
		env: {
			...process.env,
			MARK_KIT_TEST_BUNDLE_DIR: bundleDir,
		},
	});

	process.exitCode = result.status ?? 1;
} finally {
	rmSync(bundleDir, { recursive: true, force: true });
}
