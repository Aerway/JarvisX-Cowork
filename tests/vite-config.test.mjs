import assert from "node:assert/strict";
import test from "node:test";

import viteConfig from "../vite.config.ts";

test("defaults the Vite dev server to Electron's expected port", () => {
	const originalPort = process.env.PORT;
	delete process.env.PORT;

	try {
		const config = viteConfig({ command: "serve", mode: "development" });

		assert.equal(config.server?.port, 5173);
		assert.equal(Number.isNaN(config.server?.port), false);
	} finally {
		if (originalPort === undefined) {
			delete process.env.PORT;
		} else {
			process.env.PORT = originalPort;
		}
	}
});

test("defaults the Vite dev server when PORT is invalid", () => {
	const originalPort = process.env.PORT;
	process.env.PORT = "abc";

	try {
		const config = viteConfig({ command: "serve", mode: "development" });

		assert.equal(config.server?.port, 5173);
		assert.equal(Number.isNaN(config.server?.port), false);
	} finally {
		if (originalPort === undefined) {
			delete process.env.PORT;
		} else {
			process.env.PORT = originalPort;
		}
	}
});
