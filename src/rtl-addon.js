/*
 * Traycer RTL add-on  (version 2)
 *
 * Makes right-to-left text (Hebrew, Arabic, ...) lay out right-to-left in
 * Traycer's rendered markdown (the assistant's replies, plans, reasoning),
 * block by block. It is a runtime stand-in for the source fix kept in the
 * `traycer-rtl` clone (branch `feat/rtl-auto-direction`); the rules are the
 * same as that fix's `rehype-auto-direction` plugin:
 *
 *  - text blocks (p, h1-h6, th, td) get dir="auto": the browser picks each
 *    block's direction from its own first strong letter.
 *  - containers (ul, ol, blockquote, table) get the direction of their first
 *    letter, written out explicitly. dir="auto" cannot be used on them: the
 *    browser skips every child that has its own `dir`, so a container whose
 *    children are all marked would see no text and fall back to LTR.
 *  - list items are left unmarked so they follow their list.
 *  - code (pre / code) is never touched and stays left-to-right.
 *  - a `dir` that was already on an element (not set by this script) is kept.
 *
 * Two plain-text surfaces are handled too:
 *  - the message box (ProseMirror, marked `data-composer-editor`): only its
 *    root gets dir="auto". ProseMirror ignores attribute changes on its root
 *    but rebuilds a line when one inside it changes, so the lines themselves
 *    are left to the CSS half (`unicode-bidi: plaintext`).
 *  - the text of a sent message: its blocks get dir="auto".
 *  - suggested next-step buttons: each row gets its first letter's direction.
 *
 * It only reads and sets `dir` attributes inside these roots. It never
 * observes attributes, so its own writes cannot re-trigger it. Everything is
 * wrapped so a failure can never break the app.
 */
(function () {
  "use strict";

  if (window.__traycerRtlAddon) return;
  window.__traycerRtlAddon = { version: 2 };

  var MARK = "data-rtl-addon";
  var TEXT_BLOCKS = "p,h1,h2,h3,h4,h5,h6,th,td";
  var CONTAINERS = "ul,ol,blockquote,table";
  var ALL_BLOCKS = TEXT_BLOCKS + "," + CONTAINERS;
  // The text of a sent message (plain text, not markdown).
  var BUBBLE = "[data-user-message-display] [data-chat-find-unit]";
  // The message box (ProseMirror). Only its root element is marked:
  // ProseMirror ignores attribute changes on its root, but rebuilds a line
  // when an attribute inside it changes (that made typing stutter). The CSS
  // half orders each line on its own; the root's dir="auto" sets alignment.
  // Traycer replaces ProseMirror's own class, so match its data attribute too.
  var PM_ROOT = "[data-composer-editor][contenteditable='true'],.ProseMirror[contenteditable='true']";
  var EDITOR = BUBBLE;
  // Suggested next-step buttons under a reply.
  var NEXT_STEPS = "[data-testid='traycer-next-steps']";
  var ROOTS = ".md-prose," + BUBBLE + "," + PM_ROOT + "," + NEXT_STEPS;

  var LETTER = /\p{L}/u;
  var RTL_LETTER =
    /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

  /** Direction of the first letter in `el`'s text, or null when it has none. */
  function firstStrongDirection(el) {
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      var text = node.nodeValue || "";
      for (var i = 0; i < text.length; i++) {
        var ch = String.fromCodePoint(text.codePointAt(i));
        if (ch.length === 2) i++;
        if (LETTER.test(ch)) return RTL_LETTER.test(ch) ? "rtl" : "ltr";
      }
    }
    return null;
  }

  function insidePre(el) {
    return el.closest("pre") !== null;
  }

  // Sent-message bubble: every block gets dir="auto".
  function applyToEditor(root) {
    if (root.matches(BUBBLE) && !root.hasAttribute("dir")) {
      root.setAttribute("dir", "auto");
      root.setAttribute(MARK, "");
    }
    var blocks = root.querySelectorAll(TEXT_BLOCKS + ",li");
    for (var i = 0; i < blocks.length; i++) {
      var el = blocks[i];
      if (el.closest("pre") !== null) continue;
      if (el.hasAttribute("dir")) continue;
      el.setAttribute("dir", "auto");
      el.setAttribute(MARK, "");
    }
  }

  // Each next-step row gets the direction of its own first letter, written
  // out, so the CSS half can mirror its hard-coded left layout.
  function applyToNextSteps(root) {
    for (var i = 0; i < root.children.length; i++) {
      var row = root.children[i];
      if (row.hasAttribute("dir") && !row.hasAttribute(MARK)) continue;
      var direction = firstStrongDirection(row);
      if (direction === null) {
        if (row.hasAttribute(MARK)) {
          row.removeAttribute("dir");
          row.removeAttribute(MARK);
        }
      } else if (row.getAttribute("dir") !== direction) {
        row.setAttribute("dir", direction);
        row.setAttribute(MARK, "");
      }
    }
  }

  function applyToRoot(root) {
    if (root.matches(NEXT_STEPS)) {
      applyToNextSteps(root);
      return;
    }
    if (root.matches(PM_ROOT)) {
      if (!root.hasAttribute("dir")) {
        root.setAttribute("dir", "auto");
        root.setAttribute(MARK, "");
      }
      return;
    }
    if (root.matches(EDITOR)) {
      applyToEditor(root);
      return;
    }
    var blocks = root.querySelectorAll(ALL_BLOCKS);
    for (var i = 0; i < blocks.length; i++) {
      var el = blocks[i];
      if (insidePre(el)) continue;
      var ours = el.hasAttribute(MARK);
      // Someone else's explicit dir wins.
      if (el.hasAttribute("dir") && !ours) continue;

      if (el.matches(TEXT_BLOCKS)) {
        if (!ours) {
          el.setAttribute("dir", "auto");
          el.setAttribute(MARK, "");
        }
        continue;
      }

      var direction = firstStrongDirection(el);
      if (direction === null) {
        if (ours) {
          el.removeAttribute("dir");
          el.removeAttribute(MARK);
        }
      } else if (el.getAttribute("dir") !== direction) {
        el.setAttribute("dir", direction);
        el.setAttribute(MARK, "");
      }
    }
  }

  // A short timer, not requestAnimationFrame: frames stop when the window is
  // minimized or hidden, and this must keep up with a streaming reply anyway.
  var pending = new Set();
  var scheduled = false;

  function flush() {
    scheduled = false;
    var roots = Array.from(pending);
    pending.clear();
    for (var i = 0; i < roots.length; i++) {
      if (!roots[i].isConnected) continue;
      try {
        applyToRoot(roots[i]);
      } catch (error) {
        /* never break the app */
      }
    }
  }

  function schedule(root) {
    pending.add(root);
    if (scheduled) return;
    scheduled = true;
    setTimeout(flush, 16);
  }

  function collect(node) {
    var element = node.nodeType === 1 ? node : node.parentElement;
    if (!element) return;
    var host = element.closest(ROOTS);
    if (host) {
      schedule(host);
      return;
    }
    if (node.nodeType === 1) {
      var inner = node.querySelectorAll(ROOTS);
      for (var i = 0; i < inner.length; i++) schedule(inner[i]);
    }
  }

  function start() {
    try {
      var existing = document.querySelectorAll(ROOTS);
      for (var i = 0; i < existing.length; i++) schedule(existing[i]);
      new MutationObserver(function (mutations) {
        for (var m = 0; m < mutations.length; m++) {
          var mutation = mutations[m];
          if (mutation.type === "characterData") {
            collect(mutation.target);
          } else {
            collect(mutation.target);
            for (var n = 0; n < mutation.addedNodes.length; n++) {
              collect(mutation.addedNodes[n]);
            }
          }
        }
      }).observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    } catch (error) {
      /* never break the app */
    }
  }

  // Exposed for the add-on's own tests; harmless in the app.
  window.__traycerRtlAddon.applyToRoot = applyToRoot;
  window.__traycerRtlAddon.applyToEditor = applyToEditor;
  window.__traycerRtlAddon.firstStrongDirection = firstStrongDirection;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
