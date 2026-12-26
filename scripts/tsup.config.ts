import { defineConfig, type Options } from 'tsup';

// tsup's dts build injects `baseUrl` when none is set, which TypeScript 6 rejects; only this build needs the opt-out.
const dts = { compilerOptions: { ignoreDeprecations: '6.0' } } satisfies Options['dts'];

const baseOptions: Options = {
	clean: true,
	entry: ['src/**/*.ts'],
	dts,
	minify: false,
	skipNodeModulesBundle: true,
	target: 'es2021',
	tsconfig: 'tsconfig.json',
	keepNames: true,
	treeshake: true,
    outDir: 'dist',
    format: 'esm',
    sourcemap: 'inline'
};

export const createConfig = (options: Partial<Options>) => {
    return defineConfig({ ...baseOptions, ...options, dts: options.dts === true ? dts : (options.dts ?? baseOptions.dts) });
};
