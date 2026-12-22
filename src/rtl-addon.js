/*
 * Traycer RTL add-on - behaviour half. See README.md.
 *
 * Makes right-to-left text (Hebrew, Arabic, ...) lay out right-to-left in the
 * Traycer desktop app by setting HTML `dir` attributes. The rules:
 *
 *  - every block (p, h1-h6, th, td, ul, ol, blockquote, table) gets the
 *    direction of most of its words, written out explicitly. Not the first
 *    letter, which is what dir="auto" uses: a Hebrew paragraph that opens
 *    with an English word ("**Bun:** ...") would turn left-to-right. A tie
 *    goes to the first word. Words inside code are not counted.
 *  - list items are left unmarked so they follow their list.
 *  - code (pre / code) is never touched and stays left-to-right.
 *  - a `dir` that was already on an element (not set by this script) is kept.
 *
 * Where they apply (each a "root"):
 *  - MARKDOWN: rendered markdown (replies, plans, reasoning). The rules above.
 *  - SENT_MESSAGE: the text of a message you sent. The rules above, and the
 *    root itself gets a direction the same way.
 *  - COMPOSER: the message box, a ProseMirror editor. Only its root gets
 *    dir="auto". ProseMirror ignores attribute changes on its root but
 *    rebuilds a line when an attribute inside it changes, which made typing
 *    stutter; the CSS half orders each line with `unicode-bidi: plaintext`.
 *  - NEXT_STEPS: the suggested next-step buttons. Each row gets a direction
 *    the same way, and the CSS half mirrors its left-side layout.
 *
 * It never observes attributes, so its own writes cannot re-trigger it, and
 * every entry point is wrapped so a failure can never break the app.
 */
(function () {
  "use strict";

  if (window.__traycerRtlAddon) return;
  window.__traycerRtlAddon = { version: "1.3.0" };

  var MARK = "data-rtl-addon";
  var BLOCKS = "p,h1,h2,h3,h4,h5,h6,th,td,ul,ol,blockquote,table";

  var MARKDOWN = ".md-prose";
  var SENT_MESSAGE = "[data-user-message-display] [data-chat-find-unit]";
  // Traycer sets its own class list on the message box, which drops
  // ProseMirror's `ProseMirror` class, so match its data attribute too.
  var COMPOSER =
    "[data-composer-editor][contenteditable='true'],.ProseMirror[contenteditable='true']";
  var NEXT_STEPS = "[data-testid='traycer-next-steps']";
  var ROOTS = [MARKDOWN, SENT_MESSAGE, COMPOSER, NEXT_STEPS].join(",");
  // Blocks under these are never marked: code, and live editors (see COMPOSER).
  var HANDS_OFF = "pre," + COMPOSER;

  var LETTER = /\p{L}/u;
  var RTL_LETTER =
    /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

  /**
   * Direction of most of the words in `el`'s text (code not counted): "rtl",
   * "ltr", or null when it has no letters. A tie goes to the first word.
   */
  function textDirection(el) {
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var rtl = 0;
    var ltr = 0;
    var first = null;
    var node;
    while ((node = walker.nextNode())) {
      var parent = node.parentElement;
      if (parent && parent.closest("code,pre") !== null) continue;
      var text = node.nodeValue || "";
      var inWord = false;
      for (var i = 0; i < text.length; i++) {
        var ch = String.fromCodePoint(text.codePointAt(i));
        if (ch.length === 2) i++;
        if (!LETTER.test(ch)) {
          inWord = false;
          continue;
        }
        if (inWord) continue;
        inWord = true;
        var direction = RTL_LETTER.test(ch) ? "rtl" : "ltr";
        if (first === null) first = direction;
        if (direction === "rtl") rtl++;
        else ltr++;
      }
    }
    if (rtl > ltr) return "rtl";
    if (ltr > rtl) return "ltr";
    return first;
  }

  function isOurs(el) {
    return el.hasAttribute(MARK);
  }

  /** Someone else's explicit dir wins. */
  function isTheirs(el) {
    return el.hasAttribute("dir") && !isOurs(el);
  }

  function markAuto(el) {
    if (isOurs(el) || isTheirs(el)) return;
    el.setAttribute("dir", "auto");
    el.setAttribute(MARK, "");
  }

  /** Give `el` the direction of its words, or drop ours when it has none. */
  function markByText(el) {
    if (isTheirs(el)) return;
    var direction = textDirection(el);
    if (direction === null) {
      if (isOurs(el)) {
        el.removeAttribute("dir");
        el.removeAttribute(MARK);
      }
    } else if (el.getAttribute("dir") !== direction) {
      el.setAttribute("dir", direction);
      el.setAttribute(MARK, "");
    }
  }

  function applyBlockRules(root) {
    var blocks = root.querySelectorAll(BLOCKS);
    for (var i = 0; i < blocks.length; i++) {
      if (blocks[i].closest(HANDS_OFF) === null) markByText(blocks[i]);
    }
  }

  function applyToRoot(root) {
    // COMPOSER first: Traycer's artifact editor is both `.md-prose` and a
    // ProseMirror editor, and the markdown rules must not write inside it.
    if (root.matches(COMPOSER)) {
      markAuto(root);
    } else if (root.matches(NEXT_STEPS)) {
      for (var i = 0; i < root.children.length; i++) markByText(root.children[i]);
    } else if (root.matches(SENT_MESSAGE)) {
      markByText(root);
      applyBlockRules(root);
    } else {
      applyBlockRules(root);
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

  /**
   * Queue the root that holds `node`. With `searchInside` (a node that was
   * just added), also queue the roots inside it. A mutation's target is only
   * looked up, never searched: it can be <body>, and searching it would
   * re-process every root on the page whenever a tooltip opens.
   */
  function collect(node, searchInside) {
    var element = node.nodeType === 1 ? node : node.parentElement;
    if (!element) return;
    var root = element.closest(ROOTS);
    if (root) {
      schedule(root);
      return;
    }
    if (searchInside && node.nodeType === 1) {
      var inner = node.querySelectorAll(ROOTS);
      for (var i = 0; i < inner.length; i++) schedule(inner[i]);
    }
  }

  function onMutations(mutations) {
    try {
      for (var m = 0; m < mutations.length; m++) {
        var mutation = mutations[m];
        collect(mutation.target, false);
        for (var n = 0; n < mutation.addedNodes.length; n++) {
          collect(mutation.addedNodes[n], true);
        }
      }
    } catch (error) {
      /* never break the app */
    }
  }

  function start() {
    try {
      var existing = document.querySelectorAll(ROOTS);
      for (var i = 0; i < existing.length; i++) schedule(existing[i]);
      new MutationObserver(onMutations).observe(document.documentElement, {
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
  window.__traycerRtlAddon.textDirection = textDirection;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
