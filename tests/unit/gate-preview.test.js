import { afterEach, describe, expect, it } from "vitest";
import http from "node:http";
import fs from "node:fs/promises";
import { once } from "node:events";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isPreviewReadyOutput, startPreview } from "../../scripts/gate.mjs";

const servers = [];
const testRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const viteBin = path.join(testRoot, "node_modules", "vite", "bin", "vite.js");
const originalCiPort = process.env.CI_PORT;
let fixtureRoot;

afterEach(async () => {
  if (originalCiPort === undefined) {
    delete process.env.CI_PORT;
  } else {
    process.env.CI_PORT = originalCiPort;
  }
  for (const server of servers.splice(0)) {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
  }
  if (fixtureRoot) await fs.rm(fixtureRoot, { recursive: true, force: true });
  fixtureRoot = undefined;
});

async function createPreviewFixture() {
  const workRoot = path.join(testRoot, "work");
  await fs.mkdir(workRoot, { recursive: true });
  fixtureRoot = await fs.mkdtemp(path.join(workRoot, "gate-preview-"));
  await fs.mkdir(path.join(fixtureRoot, "dist"));
  await fs.writeFile(path.join(fixtureRoot, "dist", "index.html"), "<!doctype html><title>owned preview</title>");
  return fixtureRoot;
}

async function freePort() {
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function assertPortReadiness(expectedPort, wrongPort) {
  const colored = `\x1b[1m\x1b[36mLocal\x1b[39m\x1b[22m: \x1b[36mhttp://127.0.0.1:${expectedPort}/\x1b[39m\n`;
  expect(isPreviewReadyOutput(colored)).toBe(true);
  expect(isPreviewReadyOutput(`  ➜  Local:   http://127.0.0.1:${expectedPort}/\n`)).toBe(true);
  expect(isPreviewReadyOutput(`  ➜  Local:   http://127.0.0.1:${expectedPort}/\r\n`)).toBe(true);
  expect(isPreviewReadyOutput(`  ➜  Local:   http://127.0.0.1:${expectedPort}/`)).toBe(false);
  expect(isPreviewReadyOutput(`Local: http://127.0.0.1:${expectedPort}/\n`, wrongPort)).toBe(false);
  expect(isPreviewReadyOutput(`Local: http://127.0.0.1:${wrongPort}/\n`)).toBe(false);
  expect(isPreviewReadyOutput("Local: http://127.0.0.1:9/\n")).toBe(false);
  expect(isPreviewReadyOutput(`Local: http://evil.example:${expectedPort}/\n`)).toBe(false);
  expect(isPreviewReadyOutput(`Local: http://127.0.0.1:${expectedPort}.evil.example/\n`)).toBe(false);
  expect(isPreviewReadyOutput(`Error: Local: http://127.0.0.1:${expectedPort}/\n`)).toBe(false);
  expect(isPreviewReadyOutput("Local: http://127.0.0.1:notaport/\n")).toBe(false);
  expect(isPreviewReadyOutput("Local: http://127.0.0.1:70000/\n")).toBe(false);
  expect(isPreviewReadyOutput("\x1b[36mLocal\x1b[39m:\n")).toBe(false);
  expect(isPreviewReadyOutput("ready in 100 ms\n")).toBe(false);
}

describe("gate preview ownership", () => {
  it("requires a complete, newline-ended Local URL for the default preview port", () => {
    delete process.env.CI_PORT;
    assertPortReadiness(4186, 4187);
  });

  it("requires a complete, newline-ended Local URL when CI_PORT sets a custom port", async () => {
    let customPort = await freePort();
    while (customPort === 4186) {
      customPort = await freePort();
    }
    process.env.CI_PORT = String(customPort);
    assertPortReadiness(customPort, 4186);

    for (const malformed of ["abc", "0", "70000", "-1", "4186extra"]) {
      process.env.CI_PORT = malformed;
      expect(isPreviewReadyOutput("Local: http://127.0.0.1:4186/\n")).toBe(false);
      expect(isPreviewReadyOutput(`Local: http://127.0.0.1:${customPort}/\n`)).toBe(false);
    }
  });

  it("respects the ambient preview port passed to the test runner", () => {
    const raw = process.env.CI_PORT;
    const expectedPort = raw === undefined || raw === "" ? 4186 : Number(raw);
    const wrongPort = expectedPort === 4186 ? 4187 : 4186;
    assertPortReadiness(expectedPort, wrongPort);
  });

  it("waits for the launched Vite preview and returns its child", async () => {
    const port = await freePort();
    const cwd = await createPreviewFixture();
    const child = await startPreview({ port, cwd, viteBin });
    try {
      expect(child.exitCode).toBeNull();
      const response = await fetch(`http://127.0.0.1:${port}/`);
      expect(response.status).toBe(200);
    } finally {
      child.kill("SIGTERM");
      await once(child, "exit");
    }
  }, 15_000);

  it("recognizes ANSI-colored Vite readiness instead of timing out", async () => {
    const port = await freePort();
    const cwd = await createPreviewFixture();
    const fakeViteBin = path.join(cwd, "colored-preview.mjs");
    await fs.writeFile(
      fakeViteBin,
      String.raw`import http from "node:http";
const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
http.createServer((_req, res) => res.end("colored preview")).listen(port, "127.0.0.1", () => {
  process.stdout.write("\u001b[1mLocal\u001b[22m: http://127.0.0.1:" + port + "/\n");
});`,
    );
    const child = await startPreview({ port, cwd, viteBin: fakeViteBin, timeoutMs: 3_000 });
    try {
      expect(child.exitCode).toBeNull();
      const response = await fetch(`http://127.0.0.1:${port}/`);
      expect(await response.text()).toBe("colored preview");
    } finally {
      child.kill("SIGTERM");
      await once(child, "exit");
    }
  }, 8_000);
  it("recognizes an owned preview's readiness message on stderr", async () => {
    const port = await freePort();
    const cwd = await createPreviewFixture();
    const script = path.join(cwd, "stderr-preview.cjs");
    await fs.writeFile(script, [
      'const http = require("node:http");',
      'const port = Number(process.argv[process.argv.indexOf("--port") + 1]);',
      'http.createServer((_req, res) => res.end("owned stderr preview")).listen(port, "127.0.0.1", () => {',
      '  console.error("  ➜  Local: http://127.0.0.1:" + port + "/");',
      '});',
    ].join("\n"));
    const child = await startPreview({ port, cwd, viteBin: script, timeoutMs: 5_000 });
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe("owned stderr preview");
    } finally {
      child.kill("SIGTERM");
      await once(child, "exit");
    }
  }, 12_000);

  it("rejects an occupied port even when its owner returns HTTP 200", async () => {
    const port = await freePort();
    const cwd = await createPreviewFixture();
    const fixture = http.createServer((_request, response) => {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("wrong server");
    });
    servers.push(fixture);
    await new Promise((resolve) => fixture.listen(port, "127.0.0.1", resolve));

    await expect(startPreview({ port, cwd, viteBin, timeoutMs: 5_000 })).rejects.toThrow(/exited before readiness/);
    expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe("wrong server");
  }, 10_000);
});
