import esbuild from "esbuild";
import { builtinModules } from "node:module";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";

const production = process.argv[2] === "production";

// 테스트 볼트가 있으면 빌드할 때마다 플러그인 파일을 그 안으로 복사한다.
// 워크트리마다 다른 볼트를 쓰도록 EP_TEST_VAULT로 볼트 폴더 이름을 바꿀 수 있다.
const TEST_VAULT = process.env.EP_TEST_VAULT || "editor-plus-test-vault";
const TEST_PLUGIN_DIR = `${TEST_VAULT}/.obsidian/plugins/editor-plus`;
const PLUGIN_FILES = ["main.js", "manifest.json", "styles.css"];

const copyToTestVault = {
	name: "copy-to-test-vault",
	setup(build) {
		build.onEnd((result) => {
			if (result.errors.length > 0 || !existsSync(TEST_VAULT)) return;
			mkdirSync(TEST_PLUGIN_DIR, { recursive: true });
			for (const file of PLUGIN_FILES) {
				if (existsSync(file)) copyFileSync(file, `${TEST_PLUGIN_DIR}/${file}`);
			}
		});
	},
};

// 옵시디언이 실행할 때 이미 갖고 있는 모듈은 묶지 않는다.
const external = [
	"obsidian",
	"electron",
	"@codemirror/*",
	"@lezer/*",
	...builtinModules,
	...builtinModules.map((name) => `node:${name}`),
];

const context = await esbuild.context({
	entryPoints: ["src/main.ts"],
	bundle: true,
	external,
	format: "cjs",
	target: "es2018",
	logLevel: "info",
	sourcemap: production ? false : "inline",
	treeShaking: true,
	outfile: "main.js",
	plugins: [copyToTestVault],
});

if (production) {
	await context.rebuild();
	await context.dispose();
} else {
	await context.watch();
}
