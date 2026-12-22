// Tests for src/rtl-addon.js in a DOM (jsdom).
// Run:  npm install && npm test        (or: node test/run-tests.mjs)
// To use a jsdom installed elsewhere, set JSDOM_PATH to its folder.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = readFileSync(path.join(here, "..", "src", "rtl-addon.js"), "utf8");
const require = createRequire(import.meta.url);
const { JSDOM } = require(process.env.JSDOM_PATH ?? "jsdom");

function load(html) {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  dom.window.eval(script);
  return dom;
}

// The add-on batches on a ~16 ms timer.
const frame = () => new Promise((resolve) => setTimeout(resolve, 60));

let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log("ok   -", name);
  } catch (error) {
    failed++;
    console.log("FAIL -", name, "\n      ", error.message);
  }
}

const SAMPLE = `
<div class="prose md-prose"><div data-tailmark>
  <h1>סיכום</h1>
  <p>פסקה בעברית</p>
  <p>An English paragraph</p>
  <ul><li>טמפרטורה</li><li>Z offset ומהירות</li></ul>
  <ol><li>first</li><li>שני</li></ol>
  <blockquote><p>ציטוט</p></blockquote>
  <table><thead><tr><th>שם</th><th>ערך</th></tr></thead><tbody><tr><td>א</td><td>245</td></tr></tbody></table>
  <ul><li>1 - 2</li></ul>
  <pre><code>const x = 1</code></pre>
  <p dir="rtl" id="pre-set">already set</p>
</div></div>
<p id="outside">שלום מחוץ</p>`;

await test("text blocks get dir=auto", async () => {
  const dom = load(SAMPLE);
  await frame(dom);
  const d = dom.window.document;
  assert.equal(d.querySelector("h1").getAttribute("dir"), "auto");
  assert.equal(d.querySelector("p").getAttribute("dir"), "auto");
  assert.equal(d.querySelector("th").getAttribute("dir"), "auto");
  assert.equal(d.querySelector("td").getAttribute("dir"), "auto");
});

await test("a Hebrew list is rtl and its items stay unmarked", async () => {
  const dom = load(SAMPLE);
  await frame(dom);
  const ul = dom.window.document.querySelector("ul");
  assert.equal(ul.getAttribute("dir"), "rtl");
  for (const li of ul.querySelectorAll("li")) {
    assert.equal(li.getAttribute("dir"), null);
  }
});

await test("an English list stays ltr even with a later Hebrew item", async () => {
  const dom = load(SAMPLE);
  await frame(dom);
  assert.equal(dom.window.document.querySelector("ol").getAttribute("dir"), "ltr");
});

await test("quote and table take their first letter's direction", async () => {
  const dom = load(SAMPLE);
  await frame(dom);
  const d = dom.window.document;
  assert.equal(d.querySelector("blockquote").getAttribute("dir"), "rtl");
  assert.equal(d.querySelector("table").getAttribute("dir"), "rtl");
});

await test("a container with no letters keeps the inherited direction", async () => {
  const dom = load(SAMPLE);
  await frame(dom);
  const lists = dom.window.document.querySelectorAll("ul");
  assert.equal(lists[1].getAttribute("dir"), null);
});

await test("code is never touched", async () => {
  const dom = load(SAMPLE);
  await frame(dom);
  const d = dom.window.document;
  assert.equal(d.querySelector("pre").getAttribute("dir"), null);
  assert.equal(d.querySelector("pre code").getAttribute("dir"), null);
});

await test("an existing dir is kept, and text outside .md-prose is ignored", async () => {
  const dom = load(SAMPLE);
  await frame(dom);
  const d = dom.window.document;
  assert.equal(d.querySelector("#pre-set").getAttribute("dir"), "rtl");
  assert.equal(d.querySelector("#pre-set").hasAttribute("data-rtl-addon"), false);
  assert.equal(d.querySelector("#outside").getAttribute("dir"), null);
});

await test("blocks added later (a new message) are handled", async () => {
  const dom = load(`<div id="host"></div>`);
  await frame(dom);
  const d = dom.window.document;
  d.querySelector("#host").insertAdjacentHTML(
    "beforeend",
    `<div class="md-prose"><ul><li>שלום</li></ul></div>`,
  );
  await frame(dom);
  await frame(dom);
  assert.equal(d.querySelector("ul").getAttribute("dir"), "rtl");
});

await test("streaming: a list's direction follows text that arrives later", async () => {
  const dom = load(`<div class="md-prose"><ul><li id="item"></li></ul></div>`);
  await frame(dom);
  const d = dom.window.document;
  assert.equal(d.querySelector("ul").getAttribute("dir"), null);
  d.querySelector("#item").textContent = "שלום עולם";
  await frame(dom);
  await frame(dom);
  assert.equal(d.querySelector("ul").getAttribute("dir"), "rtl");
});

await test("running twice is idempotent", async () => {
  const dom = load(SAMPLE);
  await frame(dom);
  const before = dom.window.document.body.innerHTML;
  dom.window.__traycerRtlAddon.applyToRoot(dom.window.document.querySelector(".md-prose"));
  assert.equal(dom.window.document.body.innerHTML, before);
});

await test("loading the script twice does not double-install", async () => {
  const dom = load(SAMPLE);
  dom.window.eval(script);
  assert.equal(dom.window.__traycerRtlAddon.version, 2);
});

const COMPOSER = `<div data-chat-composer><div data-composer-editor class="block w-full" contenteditable="true"><p>שלום</p><p>hello</p></div></div>
<div class="ProseMirror" contenteditable="true"><p id="other">שלום</p></div>`;

await test("message box: only the editor root gets dir=auto", async () => {
  const dom = load(COMPOSER);
  await frame();
  const d = dom.window.document;
  const marked = [...d.querySelectorAll("[dir]")];
  assert.equal(marked.length, 2);
  assert.ok(marked.every((el) => el.matches("[data-composer-editor],.ProseMirror") && el.getAttribute("dir") === "auto"));
});

await test("sent message bubble gets dir=auto", async () => {
  const dom = load(`<div data-user-message-display><div data-chat-find-unit>שלום עולם</div></div><div data-chat-find-unit>x</div>`);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("[data-user-message-display] [data-chat-find-unit]").getAttribute("dir"), "auto");
  assert.equal(d.querySelector("body > [data-chat-find-unit]").hasAttribute("dir"), false);
});

await test("next-step rows take their first letter's direction", async () => {
  const dom = load(`<div data-testid="traycer-next-steps">
    <div class="group/next-step"><button><svg data-icon="inline-start"></svg><span>תעשה push ל-GitHub</span></button><button class="absolute right-1.5"></button></div>
    <div class="group/next-step"><button><span>Run the tests</span></button></div>
  </div>`);
  await frame();
  const rows = dom.window.document.querySelectorAll("[data-testid=traycer-next-steps] > div");
  assert.equal(rows[0].getAttribute("dir"), "rtl");
  assert.equal(rows[1].getAttribute("dir"), "ltr");
});

console.log(failed === 0 ? "\nall passed" : `\n${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
