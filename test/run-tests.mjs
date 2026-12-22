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
const pkg = JSON.parse(readFileSync(path.join(here, "..", "package.json"), "utf8"));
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

await test("text blocks get the direction of their words", async () => {
  const dom = load(SAMPLE);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("h1").getAttribute("dir"), "rtl");
  assert.equal(d.querySelectorAll("p")[0].getAttribute("dir"), "rtl");
  assert.equal(d.querySelectorAll("p")[1].getAttribute("dir"), "ltr");
  assert.equal(d.querySelector("th").getAttribute("dir"), "rtl");
  assert.equal(d.querySelector("td").getAttribute("dir"), "rtl");
});

await test("a Hebrew paragraph that opens with an English word stays rtl", async () => {
  const dom = load(`<div class="md-prose">
    <p id="a"><strong>Bun:</strong> זה הכלי שבעזרתו מריצים את הקוד של Traycer.</p>
    <p id="b">Install <code>זה בסדר גמור עכשיו</code> now please.</p>
    <p id="c">Issue קודם</p>
  </div>`);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("#a").getAttribute("dir"), "rtl");
  assert.equal(d.querySelector("#b").getAttribute("dir"), "ltr", "words in code are not counted");
  assert.equal(d.querySelector("#c").getAttribute("dir"), "ltr", "a tie goes to the first word");
});

await test("a block's direction follows its text as it changes", async () => {
  const dom = load(`<div class="md-prose"><p id="p">Hello</p></div>`);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("#p").getAttribute("dir"), "ltr");
  d.querySelector("#p").textContent = "Hello שלום עולם";
  await frame();
  assert.equal(d.querySelector("#p").getAttribute("dir"), "rtl");
});

await test("a Hebrew list is rtl and its items stay unmarked", async () => {
  const dom = load(SAMPLE);
  await frame();
  const ul = dom.window.document.querySelector("ul");
  assert.equal(ul.getAttribute("dir"), "rtl");
  for (const li of ul.querySelectorAll("li")) {
    assert.equal(li.getAttribute("dir"), null);
  }
});

await test("an English list stays ltr even with a later Hebrew item", async () => {
  const dom = load(SAMPLE);
  await frame();
  assert.equal(dom.window.document.querySelector("ol").getAttribute("dir"), "ltr");
});

await test("quote and table take the direction of their words", async () => {
  const dom = load(SAMPLE);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("blockquote").getAttribute("dir"), "rtl");
  assert.equal(d.querySelector("table").getAttribute("dir"), "rtl");
});

await test("a container with no letters keeps the inherited direction", async () => {
  const dom = load(SAMPLE);
  await frame();
  const lists = dom.window.document.querySelectorAll("ul");
  assert.equal(lists[1].getAttribute("dir"), null);
});

await test("code is never touched", async () => {
  const dom = load(SAMPLE);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("pre").getAttribute("dir"), null);
  assert.equal(d.querySelector("pre code").getAttribute("dir"), null);
});

await test("an existing dir is kept, and text outside .md-prose is ignored", async () => {
  const dom = load(SAMPLE);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("#pre-set").getAttribute("dir"), "rtl");
  assert.equal(d.querySelector("#pre-set").hasAttribute("data-rtl-addon"), false);
  assert.equal(d.querySelector("#outside").getAttribute("dir"), null);
});

await test("blocks added later (a new message) are handled", async () => {
  const dom = load(`<div id="host"></div>`);
  await frame();
  const d = dom.window.document;
  d.querySelector("#host").insertAdjacentHTML(
    "beforeend",
    `<div class="md-prose"><ul><li>שלום</li></ul></div>`,
  );
  await frame();
  await frame();
  assert.equal(d.querySelector("ul").getAttribute("dir"), "rtl");
});

await test("streaming: a list's direction follows text that arrives later", async () => {
  const dom = load(`<div class="md-prose"><ul><li id="item"></li></ul></div>`);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("ul").getAttribute("dir"), null);
  d.querySelector("#item").textContent = "שלום עולם";
  await frame();
  await frame();
  assert.equal(d.querySelector("ul").getAttribute("dir"), "rtl");
});

await test("running twice is idempotent", async () => {
  const dom = load(SAMPLE);
  await frame();
  const before = dom.window.document.body.innerHTML;
  dom.window.__traycerRtlAddon.applyToRoot(dom.window.document.querySelector(".md-prose"));
  assert.equal(dom.window.document.body.innerHTML, before);
});

await test("loading the script twice does not double-install", async () => {
  const dom = load(SAMPLE);
  dom.window.eval(script);
  assert.equal(dom.window.__traycerRtlAddon.version, pkg.version);
});

await test("a container whose text loses its letters is unmarked", async () => {
  const dom = load(`<div class="md-prose"><ul><li id="item">שלום</li></ul></div>`);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("ul").getAttribute("dir"), "rtl");
  d.querySelector("#item").textContent = "1 - 2";
  await frame();
  assert.equal(d.querySelector("ul").hasAttribute("dir"), false);
  assert.equal(d.querySelector("ul").hasAttribute("data-rtl-addon"), false);
});

await test("a tooltip added under <body> does not re-process every root", async () => {
  const dom = load(SAMPLE);
  await frame();
  const d = dom.window.document;
  // Strip one of our marks; if the markdown root were re-processed it would
  // come back.
  d.querySelector("h1").removeAttribute("dir");
  d.querySelector("h1").removeAttribute("data-rtl-addon");
  d.body.appendChild(d.createElement("div")).textContent = "tooltip";
  await frame();
  assert.equal(d.querySelector("h1").hasAttribute("dir"), false);
});

// The message box, as Traycer 1.5.4 renders it: its own class list (no
// `ProseMirror` class) and a data-composer-editor attribute.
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

await test("message box: typing a new line marks nothing inside (no stutter)", async () => {
  const dom = load(COMPOSER);
  await frame();
  const d = dom.window.document;
  const box = d.querySelector("[data-composer-editor]");
  box.appendChild(d.createElement("p")).textContent = "שורה חדשה";
  box.insertAdjacentHTML("beforeend", "<ul><li>פריט</li></ul>");
  box.querySelector("p").firstChild.appendData(" עוד");
  await frame();
  assert.equal(box.querySelectorAll("[dir]").length, 0);
});

await test("an editable artifact (md-prose + ProseMirror) is treated as an editor", async () => {
  const dom = load(`<div class="md-prose ProseMirror" contenteditable="true"><p>שלום</p><ul><li>א</li></ul></div>`);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector(".md-prose").getAttribute("dir"), "auto");
  assert.equal(d.querySelectorAll(".md-prose [dir]").length, 0);
});

await test("a read-only artifact (md-prose + ProseMirror) gets the markdown rules", async () => {
  const dom = load(`<div class="md-prose ProseMirror" contenteditable="false"><p>שלום</p></div>`);
  await frame();
  assert.equal(dom.window.document.querySelector("p").getAttribute("dir"), "rtl");
});

await test("sent message: plain text gets the direction of its words", async () => {
  const dom = load(`<div data-user-message-display><div data-chat-find-unit><div><p>שלום עולם</p></div></div></div><div data-chat-find-unit>x</div>`);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("[data-user-message-display] [data-chat-find-unit]").getAttribute("dir"), "rtl");
  assert.equal(d.querySelector("[data-user-message-display] p").getAttribute("dir"), "rtl");
  assert.equal(d.querySelector("body > [data-chat-find-unit]").hasAttribute("dir"), false);
});

await test("sent message: lists and quotes follow the markdown rules", async () => {
  const dom = load(`<div data-user-message-display><div data-chat-find-unit><div>
    <ul class="list-disc pl-5"><li>טמפרטורה</li><li>Z offset ומהירות</li></ul>
    <blockquote class="border-l-2 pl-3"><p>ציטוט</p></blockquote>
    <pre><code>const x = 1</code></pre>
  </div></div></div>`);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("[data-chat-find-unit]").getAttribute("dir"), "rtl");
  assert.equal(d.querySelector("ul").getAttribute("dir"), "rtl");
  for (const li of d.querySelectorAll("li")) assert.equal(li.hasAttribute("dir"), false);
  assert.equal(d.querySelector("blockquote").getAttribute("dir"), "rtl");
  assert.equal(d.querySelector("pre").hasAttribute("dir"), false);
});

const NEXT_STEPS = `<div data-testid="traycer-next-steps">
  <div id="a"><button><svg data-icon="inline-start"></svg><span>תעשה push ל-GitHub</span></button><button class="absolute right-1.5"></button></div>
  <div id="b"><button><span>Run the tests</span></button></div>
  <div id="c"><button><span>1 - 2</span></button></div>
  <div id="d" dir="ltr"><button><span>שלום</span></button></div>
</div>`;

await test("next-step rows take the direction of their words", async () => {
  const dom = load(NEXT_STEPS);
  await frame();
  const d = dom.window.document;
  assert.equal(d.querySelector("#a").getAttribute("dir"), "rtl");
  assert.equal(d.querySelector("#b").getAttribute("dir"), "ltr");
  assert.equal(d.querySelector("#c").hasAttribute("dir"), false);
  assert.equal(d.querySelector("#d").getAttribute("dir"), "ltr");
});

await test("a next-step row follows a text change", async () => {
  const dom = load(NEXT_STEPS);
  await frame();
  const d = dom.window.document;
  d.querySelector("#b span").textContent = "בדיקות";
  await frame();
  assert.equal(d.querySelector("#b").getAttribute("dir"), "rtl");
});

console.log(failed === 0 ? "\nall passed" : `\n${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
