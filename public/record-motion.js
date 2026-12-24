(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GestaltRecordMotion = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function guardEntryReveal(node, host) {
    if (!node.matches?.(".record-window") || !host.MutationObserver) return () => {};
    const guarded = new Set();
    const release = () => {
      for (const region of guarded) region.removeAttribute("inert");
      guarded.clear();
    };
    const sync = () => {
      if (!node.classList.contains("is-access-pending")) { release(); return; }
      // Keep the scroll containers active while their contents are gated.
      for (const region of node.querySelectorAll(":scope > .record-layout > *, :scope > .record-link-feedback, :scope > .window-bar .window-control-group, :scope > .setup-window-shell :is(.setup-prompt-actions, .setup-console-body, .setup-note-file-shell, .setup-notes-terminal)")) {
        if (region.hasAttribute("inert")) continue;
        region.setAttribute("inert", "");
        guarded.add(region);
      }
    };
    const observer = new host.MutationObserver(sync);
    sync();
    observer.observe(node, { attributes: true, attributeFilter: ["class"] });
    return () => { observer.disconnect(); release(); };
  }

  const tabbableIn = (node) => [...node.querySelectorAll("button, a[href], input, select, textarea, summary, [tabindex]")]
    .filter((control) => control.tabIndex >= 0 && !control.disabled && control.getClientRects().length && !control.closest("[inert], [hidden]"));
  // Tab stays inside the open windows and goes round from the last control to the first. With a side
  // window open that is both of them, the entry first; a window that holds the focus itself starts at its
  // own first control.
  function cycleTab(event, node, windows, doc) {
    const controls = windows.flatMap(tabbableIn);
    const current = controls.indexOf(doc.activeElement);
    if (controls.length && current !== -1 && !(event.shiftKey && current === 0) && !(!event.shiftKey && current === controls.length - 1)) return;
    event.preventDefault();
    const range = current === -1 && windows.length > 1 ? tabbableIn(node) : controls;
    (event.shiftKey ? range.at(-1) || node : range[0] || node).focus({ preventScroll: true });
  }

  function focusWithin(node, host = globalThis.window) {
    if (!node) return () => {};
    const doc = host.document;
    const previous = doc.activeElement;
    const releaseReveal = guardEntryReveal(node, host);
    const onKey = (event) => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      if (node.classList?.contains("is-access-pending")) {
        event.preventDefault();
        (tabbableIn(node).find((control) => control.matches(".pocket-record-back")) || node).focus({ preventScroll: true });
        return;
      }
      const side = node.matches?.(".record-window") ? node.parentNode?.querySelector?.(":scope > .side-window:not([hidden]):not([data-closing])") : null;
      cycleTab(event, node, side ? [node, side] : [node], doc);
    };
    node.addEventListener("keydown", onKey);
    node.focus({ preventScroll: true });
    return () => {
      node.removeEventListener("keydown", onKey);
      releaseReveal();
      // Do not steal focus from a restore button or a nested window.
      if (doc.activeElement !== doc.body && !node.contains(doc.activeElement)) return;
      const target = previous !== doc.body && previous?.isConnected && previous.getClientRects().length && !previous.closest("[inert], [hidden]")
        ? previous : [...doc.querySelectorAll("[data-search-toggle], .archive-menu-toggle")].find((control) => control.getClientRects().length && !control.closest("[inert], [hidden]"));
      target?.focus({ preventScroll: true });
    };
  }
  function createController(host = globalThis.window) {
    const doc = host.document;
    let active = null;
    function cancel() { active?.cancel(); }
    function run({ node, target, enabled = true, onComplete }, closing = false) {
      if (active) return;
      const motion = host.matchMedia("(prefers-reduced-motion: reduce)");
      const hide = () => {
        if (!node) return;
        for (const media of node.querySelectorAll?.("video, audio") ?? []) media.pause();
        node.hidden = true;
      };
      if (!node || !enabled || motion.matches || doc.hidden || typeof node.animate !== "function") {
        hide();
        onComplete();
        return;
      }
      if (!closing) target?.setAttribute?.("data-motion-destination", "");
      const rect = node.getBoundingClientRect();
      const destination = target?.getBoundingClientRect();
      const x = destination?.width ? destination.left + destination.width / 2 : host.innerWidth - 110;
      const y = destination?.height ? destination.top + destination.height / 2 : host.innerHeight - 36;
      const dx = x - rect.left - rect.width / 2;
      const dy = y - rect.top - rect.height / 2;
      const style = host.getComputedStyle(node);
      const base = style.transform === "none" ? "" : style.transform;
      const opacityValue = Number.parseFloat(style.opacity);
      const opacity = Number.isFinite(opacityValue) ? opacityValue : 1;
      const endX = Math.max(0.03, Math.min(0.14, (destination?.width || 44) / Math.max(1, rect.width)));
      const endY = Math.max(0.03, Math.min(0.14, (destination?.height || 44) / Math.max(1, rect.height)));
      const wasInert = node.inert;
      let animation, finished = false;
      const contents = [];
      const consume = (event) => { event.preventDefault(); event.stopImmediatePropagation(); };
      const cleanup = () => {
        doc.removeEventListener("click", consume, true);
        doc.removeEventListener("keydown", consume, true);
        doc.removeEventListener("visibilitychange", onVisibility);
        motion.removeEventListener("change", onMotion);
        node.removeAttribute("data-record-retracting");
        node.removeAttribute("data-record-closing");
        node.removeAttribute("data-record-content-hidden");
        target?.removeAttribute?.("data-motion-destination");
        node.inert = wasInert;
        active = null;
      };
      const finish = () => {
        if (finished) return;
        finished = true;
        // Hide before cancelling the filled animation so the original frame cannot flash back.
        hide();
        cleanup();
        for (const content of contents) content.cancel();
        animation?.cancel();
        onComplete();
      };
      const onVisibility = () => { if (doc.hidden) finish(); };
      const onMotion = () => { if (motion.matches) finish(); };
      active = { cancel() {
        if (finished) return;
        finished = true;
        cleanup();
        for (const content of contents) content.cancel();
        animation?.cancel();
      } };
      node.inert = true;
      node.setAttribute("data-record-retracting", "");
      if (closing) node.setAttribute("data-record-closing", "");
      doc.addEventListener("click", consume, true);
      doc.addEventListener("keydown", consume, true);
      doc.addEventListener("visibilitychange", onVisibility);
      motion.addEventListener("change", onMotion);
      try {
        const sheet = closing && node.classList.contains("is-field-paper-reader") ? doc.querySelector?.(".field-paper-front") : null;
        const face = sheet?.querySelector?.(".field-paper-face");
        const spot = face?.getBoundingClientRect?.();
        if (spot?.width && spot.height) {
          // Put back on the desk: the paper lifts a touch, travels down to the front sheet's place,
          // shrinks to its size and takes its lean, then is gone as it lands on it.
          const lean = Number.parseFloat(host.getComputedStyle(sheet).rotate) || 0;
          const tx = spot.left + spot.width / 2 - rect.left - rect.width / 2;
          const ty = spot.top + spot.height / 2 - rect.top - rect.height / 2;
          // The sheet leans, so its box is a little larger than the sheet: scale to its own size.
          const sx = (face.offsetWidth || spot.width) / Math.max(1, rect.width), sy = (face.offsetHeight || spot.height) / Math.max(1, rect.height);
          animation = node.animate([
            { offset: 0, transform: `translate(0px, 0px) ${base} rotate(0deg) scale(1, 1)`, opacity, easing: "cubic-bezier(.3, 0, .5, 1)" },
            { offset: 0.18, transform: `translate(0px, -6px) ${base} rotate(0deg) scale(1.01, 1.01)`, opacity, easing: "cubic-bezier(.35, 0, .2, 1)" },
            { offset: 0.9, transform: `translate(${tx}px, ${ty}px) ${base} rotate(${lean}deg) scale(${sx}, ${sy})`, opacity },
            { offset: 1, transform: `translate(${tx}px, ${ty}px) ${base} rotate(${lean}deg) scale(${sx}, ${sy})`, opacity: 0 }
          ], { duration: 520, easing: "linear", fill: "forwards" });
        } else if (closing && node.classList.contains("is-field-paper-reader")) {
          // The unfold run backwards: the sheet folds down along its length and settles back onto
          // the desk, tilting as it goes. Only the last stretch fades.
          animation = node.animate([
            { offset: 0, transform: `${base} translateY(0) rotate(0deg) scale(1, 1)`, opacity, transformOrigin: "center bottom" },
            { offset: 0.55, transform: `${base} translateY(14px) rotate(-1.2deg) scale(.95, .62)`, opacity, transformOrigin: "center bottom" },
            { offset: 1, transform: `${base} translateY(40px) rotate(-3deg) scale(.86, .43)`, opacity: 0, transformOrigin: "center bottom" }
          ], { duration: 380, easing: "cubic-bezier(.55, 0, .75, .2)", fill: "forwards" });
        } else if (closing) {
          // The open run backwards: each content surface folds into its centre line (no dissolve),
          // then the frame closes to a two-pixel line and the line retracts to a point. Only the
          // last sliver of the point fades. Never clone the record.
          for (const child of node.children ?? []) {
            const value = Number.parseFloat(host.getComputedStyle(child).opacity);
            const from = Number.isFinite(value) ? value : 1;
            const content = child.animate([
              { offset: 0, transform: "scaleY(1)", opacity: from, transformOrigin: "center" },
              { offset: 0.8, transform: "scaleY(0.02)", opacity: from, transformOrigin: "center" },
              { offset: 1, transform: "scaleY(0.02)", opacity: 0, transformOrigin: "center" }
            ], { duration: 120, easing: "cubic-bezier(0.7, 0, 0.84, 0)", fill: "forwards" });
            content.finished.catch(() => {});
            contents.push(content);
          }
          // Once folded, stop compositing the nested content during frame contraction.
          Promise.all(contents.map((content) => content.finished)).then(() => {
            if (!finished) node.setAttribute("data-record-content-hidden", "");
          }, () => {});
          const lineHeight = Math.min(1, 2 / Math.max(1, rect.height));
          animation = node.animate([
            { offset: 0, transform: `${base} scale(1, 1)`, opacity, transformOrigin: "center", easing: "steps(1, end)" },
            { offset: 0.3, transform: `${base} scale(1, 1)`, opacity, transformOrigin: "center", easing: "cubic-bezier(0.7, 0, 0.84, 0)" },
            { offset: 0.62, transform: `${base} scale(1, ${lineHeight})`, opacity, transformOrigin: "center", easing: "cubic-bezier(0.7, 0, 0.84, 0)" },
            { offset: 0.94, transform: `${base} scale(0.01, ${lineHeight})`, opacity, transformOrigin: "center" },
            { offset: 1, transform: `${base} scale(0.01, ${lineHeight})`, opacity: 0, transformOrigin: "center" }
          ], { duration: 420, easing: "linear", fill: "forwards" });
        } else animation = node.animate([
          { offset: 0, transform: `translate(0px, 0px) ${base} scale(1, 1)`, opacity, transformOrigin: "center" },
          { offset: 0.24, transform: `translate(${dx * 0.08}px, ${dy * 0.06}px) ${base} scale(0.86, 0.98)`, opacity, transformOrigin: "center" },
          { offset: 0.7, transform: `translate(${dx * 0.64}px, ${dy * 0.57}px) ${base} scale(0.25, 0.48)`, opacity: opacity * 0.8, transformOrigin: "center" },
          { offset: 1, transform: `translate(${dx}px, ${dy}px) ${base} scale(${endX}, ${endY})`, opacity: 0, transformOrigin: "center" }
        ], { duration: 480, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" });
        animation.finished.then(finish, finish);
      } catch { finish(); }
    }
    return { minimize: (options) => run(options), close: (options) => run(options, true), cancel, destroy: cancel, get busy() { return Boolean(active); } };
  }
  // The side window: one read-only window beside the entry. This places the pair, slides the entry over,
  // and looks after focus and Escape; it never touches what is inside the entry, so an editor there keeps
  // its draft and its caret. Without room for two (the entry would fall under sideMinimum) it opens over
  // the entry, which waits underneath, still mounted. Returns a cleanup.
  const sideMinimum = 680;
  const sideMotion = { duration: 300, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" };
  const centre = (rect) => rect.left + rect.width / 2;
  // One press of Escape closes one window: while the key is still down, its repeats do nothing more.
  function spendEscape(doc) {
    const onKey = (event) => {
      if (event.type === "keydown" && event.key === "Escape" && event.repeat) { event.preventDefault(); return; }
      if (event.key !== "Escape") return;
      doc.removeEventListener("keydown", onKey, true);
      doc.removeEventListener("keyup", onKey, true);
    };
    doc.addEventListener("keydown", onKey, true);
    doc.addEventListener("keyup", onKey, true);
  }
  function bindSideWindow(node, main, { onClose, still = false } = {}, host = globalThis.window) {
    const doc = host.document, desk = node.parentNode;
    let previous = doc.activeElement, escapeHeld = false;
    const before = main.getBoundingClientRect();
    function place() {
      if (!main.isConnected) return;
      // A field paper is narrower than the minimum to begin with: it only has to keep its own width.
      desk.removeAttribute("data-side-window");
      const natural = main.offsetWidth;
      desk.setAttribute("data-side-window", "beside");
      const size = Number.parseFloat(host.getComputedStyle(main).getPropertyValue("--desktop-size")) || 1;
      const beside = host.matchMedia("(min-width: 761px)").matches && main.offsetWidth >= Math.min(sideMinimum * size, natural);
      if (!beside) desk.setAttribute("data-side-window", "over");
      // Kept on the window itself, so it still says so while the pair is minimized.
      if (beside) node.removeAttribute("data-over");
      else node.setAttribute("data-over", "");
      const held = !beside && main.contains(doc.activeElement);
      main.inert = !beside;
      // Two open windows: neither is modal. On top of the entry, the side window is.
      main.setAttribute("aria-modal", "false");
      node.setAttribute("aria-modal", String(!beside));
      if (held) node.focus({ preventScroll: true });
      return beside;
    }
    function slide(from) {
      const shift = centre(from) - centre(main.getBoundingClientRect());
      if (Math.abs(shift) >= 1 && !prefersReducedMotion(host)) main.animate?.([{ translate: `${shift}px 0` }, { translate: "0 0" }], sideMotion);
    }
    const escape = (event) => event.key === "Escape" && !event.defaultPrevented && !event.repeat && !event.isComposing && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
    const close = (event) => { event.preventDefault(); event.stopPropagation(); onClose(); };
    const onKey = (event) => {
      if (escape(event)) close(event);
      else if (event.key === "Tab" && !event.defaultPrevented) cycleTab(event, node, [main, node], doc);
    };
    // With the focus nowhere in particular, Escape still means the side window before the entry.
    const onLooseKey = (event) => {
      if (event.key === "Escape") escapeHeld = true;
      if (event.target === doc.body && escape(event) && !main.hasAttribute("data-record-retracting")) close(event);
    };
    const onKeyUp = (event) => { if (event.key === "Escape") escapeHeld = false; };
    // The field last used in the entry, for when the focus comes back to it.
    const onFocusIn = (event) => { previous = event.target; };
    const beside = place();
    if (!still && !prefersReducedMotion(host)) {
      slide(before);
      node.animate?.([{ opacity: 0, translate: beside ? "72px 0" : "0 10px" }, { opacity: 1, translate: "0 0" }], sideMotion);
    }
    node.addEventListener("keydown", onKey);
    main.addEventListener("focusin", onFocusIn);
    doc.addEventListener("keydown", onLooseKey, true);
    doc.addEventListener("keyup", onKeyUp, true);
    host.addEventListener("resize", place);
    const observer = host.ResizeObserver ? new host.ResizeObserver(place) : null;
    observer?.observe(main);
    return () => {
      node.removeEventListener("keydown", onKey);
      main.removeEventListener("focusin", onFocusIn);
      doc.removeEventListener("keydown", onLooseKey, true);
      doc.removeEventListener("keyup", onKeyUp, true);
      if (escapeHeld) spendEscape(doc);
      host.removeEventListener("resize", place);
      observer?.disconnect();
      const from = main.getBoundingClientRect();
      desk.removeAttribute("data-side-window");
      main.setAttribute("aria-modal", "true");
      // Also when both are being minimized, or the entry would come back unusable.
      main.inert = false;
      if (!main.isConnected || main.hidden) return;
      if (node.hasAttribute("data-leaving")) slide(from);
      // Back to where the writing was, unless the focus has already moved on.
      if (doc.activeElement !== doc.body && !node.contains(doc.activeElement)) return;
      (main.contains(previous) && previous.isConnected ? previous : main).focus({ preventScroll: true });
    };
  }
  // Closing only the side window: a still copy (inert, without ids) slips away while the entry returns to
  // the centre. Called just before the window itself is removed.
  function leaveSideWindow(node, host = globalThis.window) {
    if (!node || node.hidden || prefersReducedMotion(host) || typeof node.animate !== "function") return;
    node.setAttribute("data-leaving", "");
    const box = node.getBoundingClientRect();
    const ghost = node.cloneNode(true);
    for (const part of [ghost, ...ghost.querySelectorAll("[id]")]) part.removeAttribute("id");
    ghost.setAttribute("data-closing", "");
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    Object.assign(ghost.style, { inset: "auto", left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, maxBlockSize: "none" });
    for (const media of ghost.querySelectorAll("video, audio")) { media.autoplay = false; media.pause?.(); }
    node.parentNode.appendChild(ghost);
    const body = ghost.querySelector(".side-window-body");
    if (body) body.scrollTop = node.querySelector(".side-window-body").scrollTop;
    const remove = () => ghost.remove();
    ghost.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "48px 0" }], { duration: 180, easing: "ease-in", fill: "forwards" }).finished.then(remove, remove);
  }
  // Tabs inside an entry. The underline glides to the tab you chose (placed without motion the first
  // time), and the new content arrives with a short fade and a few pixels of slide in the direction
  // you moved. Reduced Motion: the underline jumps and the content simply appears.
  function prefersReducedMotion(host) {
    try { return Boolean(host?.matchMedia?.("(prefers-reduced-motion: reduce)").matches); } catch { return false; }
  }
  function placeTabIndicator(links, host = globalThis) {
    const current = links?.querySelector?.('[aria-current="true"]');
    // Not laid out yet (hidden or still arriving): keep the tab's own underline until it can be measured.
    if (!current || !current.offsetWidth) { links?.removeAttribute?.("data-indicator"); links?.removeAttribute?.("data-indicator-live"); return false; }
    // The first placement just sets it; every later one glides.
    if (links.hasAttribute("data-indicator") && !prefersReducedMotion(host)) links.setAttribute("data-indicator-live", "");
    links.style.setProperty("--tab-x", `${current.offsetLeft}px`);
    links.style.setProperty("--tab-y", `${current.offsetTop + current.offsetHeight - 2}px`);
    links.style.setProperty("--tab-w", String(current.offsetWidth));
    links.setAttribute("data-indicator", "");
    return true;
  }
  function enterTabContent(panel, direction, host = globalThis) {
    if (!panel || prefersReducedMotion(host)) return false;
    panel.removeAttribute("data-tab-enter");
    void panel.offsetWidth;
    panel.setAttribute("data-tab-enter", direction < 0 ? "back" : "forward");
    return true;
  }
  // Small entrances inside an entry (the note paper rising, the index settling back, the row you came
  // back to): restart a named CSS entrance on a node. Reduced Motion: nothing moves.
  function markEntrance(node, name, host = globalThis) {
    if (!node || prefersReducedMotion(host)) return false;
    node.removeAttribute("data-motion-enter");
    void node.offsetWidth;
    node.setAttribute("data-motion-enter", name);
    return true;
  }
  // Images in a note, and the Current Game cover, fade in once they have arrived instead of popping in. One listener for
  // the page (load and error don't bubble, so it listens while they travel down); images already loaded
  // when it starts are marked at once, so nothing can be left waiting.
  function watchImageArrivals(doc = globalThis.document) {
    const root = doc?.documentElement;
    if (!root || root.hasAttribute("data-image-arrival")) return false;
    const arrive = (event) => { if (event.target?.matches?.(".record-body img, .game-cover img")) event.target.setAttribute("data-arrived", ""); };
    doc.addEventListener("load", arrive, true);
    doc.addEventListener("error", arrive, true);
    for (const image of doc.querySelectorAll(".record-body img, .game-cover img")) if (image.complete) image.setAttribute("data-arrived", "");
    root.setAttribute("data-image-arrival", "");
    return true;
  }
  // accessRevealMs is the whole record access timeline in globals.css: the last panel settles by 1420ms.
  return Object.freeze({ createController, focusWithin, bindSideWindow, leaveSideWindow, placeTabIndicator, enterTabContent, markEntrance, watchImageArrivals, paperRevealMs: 740, accessRevealMs: 1500 });
});
