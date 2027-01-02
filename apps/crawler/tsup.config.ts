import { createConfig } from '../../scripts/tsup.config.js';

export default createConfig({
	entry: ['src/**/*.ts', '!src/**/*.test.ts', '!src/**/*.spec.ts'],
	dts: false,
	splitting: false,
	external: ['@sirubot/prisma', '@prisma/adapter-pg'],
	banner: {
		js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"
	}
});
