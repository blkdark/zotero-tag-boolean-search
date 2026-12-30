/* global Zotero */

"use strict";

const MENU_ITEM_ID = "zotero-tag-boolean-no-tag";
const MENU_SEP_ID = "zotero-tag-boolean-separator";
const STYLE_ID = "zotero-tag-boolean-style";
const EXCLUDED_CLASS = "zotero-tag-excluded";
const TAG_SELECTOR_MATCH = "#zotero-tag-selector, .zotero-tag-selector";

const patchedWindows = new Map();
const patchedTagSelectors = new WeakMap();
const patchedTagSelectorClasses = new Map();
const tagSelectorByElement = new WeakMap();
const elementByTagSelector = new WeakMap();

let origCollectionRowSetTags = null;
let origCollectionRowGetSearchObject = null;
let origCollectionRowIsSearchMode = null;

function isSetLike(val) {
  return Boolean(
    val &&
      typeof val.has === "function" &&
      typeof val[Symbol.iterator] === "function"
  );
}

function setsEqual(a, b) {
  if (a.size !== b.size) {
    return false;
  }
  for (const item of a) {
    if (!b.has(item)) {
      return false;
    }
  }
  return true;
}

function getExcludedTags(tagSelector) {
  if (!tagSelector) {
    return new Set();
  }
  if (!tagSelector._excludedTags) {
    tagSelector._excludedTags = new Set();
  }
  return tagSelector._excludedTags;
}

function getTagNameFromElement(el) {
  if (!el) {
    return "";
  }
  const labelEl = el.querySelector("span");
  return labelEl ? labelEl.textContent : el.textContent;
}

function getAllTagSelectorsInWindow(win) {
  const list = [];
  const seen = new Set();
  const add = (ts) => {
    if (ts && !seen.has(ts)) {
      seen.add(ts);
      list.push(ts);
    }
  };
  for (const view of win?.ZoteroPane?.libraryViews || []) {
    add(view?.tagSelector);
  }
  add(win?.ZoteroPane?.tagSelector);
  return list;
}

function findElementForTagSelector(tagSelector, win) {
  const cached = elementByTagSelector.get(tagSelector);
  if (cached) {
    return cached;
  }
  if (tagSelector?.props?.element) {
    return tagSelector.props.element;
  }
  for (const view of win?.ZoteroPane?.libraryViews || []) {
    if (view?.tagSelector === tagSelector) {
      return view.getElement?.("zotero-tag-selector") || null;
    }
  }
  const doc = win?.document;
  if (!doc) {
    return null;
  }
  if (typeof tagSelector?.props?.container === "string") {
    return (
      doc
        .getElementById(tagSelector.props.container)
        ?.querySelector(TAG_SELECTOR_MATCH) || null
    );
  }
  if (tagSelector?.props?.container?.querySelector) {
    return tagSelector.props.container.querySelector(TAG_SELECTOR_MATCH);
  }
  return doc.getElementById("zotero-tag-selector");
}

function findTagSelectorForElement(tagSelectorEl, win) {
  if (!tagSelectorEl) {
    return win?.ZoteroPane?.tagSelector || null;
  }
  const mapped = tagSelectorByElement.get(tagSelectorEl);
  if (mapped) {
    return mapped;
  }
  for (const view of win?.ZoteroPane?.libraryViews || []) {
    if (
      view?.tagSelector &&
      view.getElement?.("zotero-tag-selector") === tagSelectorEl
    ) {
      tagSelectorByElement.set(tagSelectorEl, view.tagSelector);
      elementByTagSelector.set(view.tagSelector, tagSelectorEl);
      return view.tagSelector;
    }
  }
  return win?.ZoteroPane?.tagSelector || null;
}

function syncExcludedTagStylesForElement(tagSelectorEl, tagSelector) {
  if (!tagSelectorEl) {
    return;
  }
  const excluded = getExcludedTags(tagSelector);
  const items = tagSelectorEl.querySelectorAll(".tag-selector-item");
  for (const el of items) {
    const name = getTagNameFromElement(el);
    const shouldExclude = excluded.has(name);
    const hasClass = el.classList.contains(EXCLUDED_CLASS);
    if (shouldExclude && !hasClass) {
      el.classList.add(EXCLUDED_CLASS);
    } else if (!shouldExclude && hasClass) {
      el.classList.remove(EXCLUDED_CLASS);
    }
  }
}

function syncExcludedTagStyles(win, tagSelector = null) {
  const doc = win?.document;
  if (!doc) {
    return;
  }
  if (tagSelector) {
    const el = findElementForTagSelector(tagSelector, win);
    if (el) {
      syncExcludedTagStylesForElement(el, tagSelector);
      return;
    }
  }
  const containers = doc.querySelectorAll(TAG_SELECTOR_MATCH);
  for (const el of containers) {
    const ts = findTagSelectorForElement(el, win);
    syncExcludedTagStylesForElement(el, ts);
  }
}

function scheduleSyncExcludedTagStyles(win, tagSelector = null) {
  syncExcludedTagStyles(win, tagSelector);
  if (typeof win?.requestAnimationFrame === "function") {
    win.requestAnimationFrame(() => syncExcludedTagStyles(win, tagSelector));
  }
}

async function applyTagSelectionChange(win, tagSelector) {
  if (typeof tagSelector?.props?.onSelection === "function") {
    await tagSelector.props.onSelection(tagSelector.getTagSelection());
  } else if (win?.ZoteroPane?.updateTagFilter) {
    await win.ZoteroPane.updateTagFilter();
  }
  if (typeof tagSelector?.forceUpdate === "function") {
    tagSelector.forceUpdate();
  }
  scheduleSyncExcludedTagStyles(win, tagSelector);
}

function toggleExcludedTag(win, ts, tagName) {
  if (!ts || !tagName) {
    return;
  }
  attachTagSelectorInstance(ts, win);
  const excluded = getExcludedTags(ts);
  if (excluded.has(tagName)) {
    excluded.delete(tagName);
  } else {
    excluded.add(tagName);
    ts.selectedTags?.delete(tagName);
  }
  void applyTagSelectionChange(win, ts);
}

function attachTagSelectorInstance(tagSelector, win, domEl = null) {
  if (!tagSelector) {
    return;
  }
  const resolvedEl = domEl || findElementForTagSelector(tagSelector, win);
  if (resolvedEl) {
    tagSelectorByElement.set(resolvedEl, tagSelector);
    elementByTagSelector.set(tagSelector, resolvedEl);
    observeTagSelectorElement(win, resolvedEl);
  }

  if (patchedTagSelectors.has(tagSelector)) {
    return;
  }
  getExcludedTags(tagSelector);

  const origHandleTagSelected = tagSelector.handleTagSelected;
  const origHandleTagContext = tagSelector.handleTagContext;
  patchedTagSelectors.set(tagSelector, {
    origHandleTagSelected,
    origHandleTagContext,
    win,
  });

  if (typeof origHandleTagSelected === "function") {
    tagSelector.handleTagSelected = function (tagName) {
      const excluded = getExcludedTags(tagSelector);
      if (excluded.has(tagName)) {
        excluded.delete(tagName);
        void applyTagSelectionChange(win, tagSelector);
        return;
      }
      return origHandleTagSelected.call(this, tagName);
    };
  }

  if (typeof origHandleTagContext === "function") {
    tagSelector.handleTagContext = function (tag, ev) {
      // Ensure contextTag is set before openPopupAtScreen fires popupshowing
      this.contextTag = tag;
      return origHandleTagContext.call(this, tag, ev);
    };
  }

  if (typeof tagSelector.forceUpdate === "function") {
    tagSelector.forceUpdate();
  }
}

function findWindowForTagSelector(tagSelector) {
  const meta = patchedTagSelectors.get(tagSelector);
  if (meta?.win) {
    return meta.win;
  }
  for (const win of Zotero.getMainWindows()) {
    if (getAllTagSelectorsInWindow(win).includes(tagSelector)) {
      return win;
    }
  }
  return Zotero.getMainWindow?.() || null;
}

function patchCollectionTreeRow() {
  const proto = Zotero?.CollectionTreeRow?.prototype;
  if (!proto || origCollectionRowSetTags) {
    return;
  }

  origCollectionRowSetTags = proto.setTags;
  origCollectionRowGetSearchObject = proto.getSearchObject;
  origCollectionRowIsSearchMode = proto.isSearchMode;

  if (typeof origCollectionRowIsSearchMode === "function") {
    proto.isSearchMode = function () {
      if (this._excludedTags?.size) {
        return true;
      }
      return origCollectionRowIsSearchMode.call(this);
    };
  }

  proto.setTags = function (tags) {
    const baseChanged = origCollectionRowSetTags.call(this, tags);
    const oldExcluded = isSetLike(this._excludedTags)
      ? this._excludedTags
      : new Set();
    const newExcluded = isSetLike(tags?._excludedTags)
      ? new Set(tags._excludedTags)
      : new Set();

    if (!setsEqual(oldExcluded, newExcluded)) {
      this._excludedTags = newExcluded;
      this.clearCache();
      return true;
    }
    return baseChanged;
  };

  proto.getSearchObject = async function (options = {}) {
    const baseSearch = await origCollectionRowGetSearchObject.call(this, options);
    if (options.unfiltered || !this._excludedTags?.size) {
      return baseSearch;
    }
    if (baseSearch._tagBooleanExcludedApplied) {
      return baseSearch;
    }

    const excludedTags = new Set(this._excludedTags);
    const hasOtherFilters = Boolean(
      this.searchText || this.advancedSearch || this.tags?.size
    );

    const wrapper = new Zotero.Search();
    if (this.isFeeds?.()) {
      wrapper.addCondition("feed", true);
    } else if (
      this.ref?.libraryID !== undefined &&
      this.ref?.libraryID !== null
    ) {
      wrapper.libraryID = this.ref.libraryID;
    }

    if (this.isTrash?.()) {
      wrapper.addCondition("deleted", "true");
      wrapper.addCondition("includeDeleted", "true");
    }

    // Without other search filters, baseSearch scopes to top-level items AND
    // all their children; restrict wrapper to top-level items so child
    // attachments/notes don't pull excluded parents back into the tree.
    if (!hasOtherFilters) {
      wrapper.addCondition("noChildren", "true");
    }

    for (const tag of excludedTags) {
      wrapper.addCondition("tag", "isNot", tag);
    }

    wrapper.setScope(baseSearch, false);

    if (hasOtherFilters && typeof Zotero.Items?.getAsync === "function") {
      const origWrapperSearch = wrapper.search;
      wrapper.search = async function (asTempTable) {
        const ids = await origWrapperSearch.call(this, false);
        if (!ids?.length) {
          return asTempTable ? Zotero.Search.idsToTempTable([]) : [];
        }
        const excludedLower = new Set(
          [...excludedTags].map((t) => t.toLowerCase())
        );
        const items = await Zotero.Items.getAsync(ids);
        const filteredIDs = [];
        for (const item of items) {
          let ancestor = item;
          let isExcluded = false;
          while (ancestor) {
            const itemTags = ancestor.getTags?.() || [];
            if (
              itemTags.some((t) =>
                excludedLower.has((t.tag || "").toLowerCase())
              )
            ) {
              isExcluded = true;
              break;
            }
            const parentID = ancestor.parentItemID;
            ancestor = parentID ? Zotero.Items.get(parentID) : null;
          }
          if (!isExcluded) {
            filteredIDs.push(item.id);
          }
        }
        return asTempTable
          ? Zotero.Search.idsToTempTable(filteredIDs)
          : filteredIDs;
      };
    }

    wrapper._tagBooleanExcludedApplied = true;
    this._cachedSearch = wrapper;
    return wrapper;
  };
}

function patchTagSelectorClass(win = null) {
  // Zotero 11 exposes TagSelectorContainer per window; Zotero 10 uses Zotero.TagSelector
  const candidates = [win?.TagSelectorContainer, Zotero?.TagSelector].filter(
    Boolean
  );

  for (const TagSelector of candidates) {
    const proto = TagSelector?.prototype;
    if (!proto || patchedTagSelectorClasses.has(TagSelector)) {
      continue;
    }

    const originals = {
      init: TagSelector.init,
      getTagsAndScope: proto.getTagsAndScope,
      getTagSelection: proto.getTagSelection,
      clearTagSelection: proto.clearTagSelection,
      deselectAll: proto.deselectAll,
      componentDidUpdate: proto.componentDidUpdate,
    };
    patchedTagSelectorClasses.set(TagSelector, originals);

    TagSelector.init = async function (domEl, opts) {
      const instance = await originals.init.call(this, domEl, opts);
      const targetWin =
        domEl?.ownerDocument?.defaultView || findWindowForTagSelector(instance);
      if (instance && targetWin) {
        attachTagSelectorInstance(instance, targetWin, domEl);
        syncExcludedTagStyles(targetWin, instance);
      }
      return instance;
    };

    proto.getTagSelection = function () {
      const selected = originals.getTagSelection.call(this);
      const result = new Set(isSetLike(selected) ? selected : []);
      result._excludedTags = new Set(getExcludedTags(this));
      return result;
    };

    proto.clearTagSelection = function () {
      getExcludedTags(this).clear();
      originals.clearTagSelection.call(this);
      const targetWin = findWindowForTagSelector(this);
      if (targetWin) {
        syncExcludedTagStyles(targetWin, this);
      }
    };

    proto.deselectAll = function () {
      getExcludedTags(this).clear();
      originals.deselectAll.call(this);
      const targetWin = findWindowForTagSelector(this);
      if (targetWin) {
        syncExcludedTagStyles(targetWin, this);
      }
    };

    proto.getTagsAndScope = async function () {
      const result = await originals.getTagsAndScope.call(this);
      const excluded = getExcludedTags(this);
      if (!excluded.size || !result) {
        return result;
      }

      const existing = new Set((result.tags || []).map((t) => t.tag));
      const missing = [];
      for (const name of excluded) {
        if (!existing.has(name)) {
          missing.push({ tag: name, type: 0 });
        }
      }

      const scope = new Set(isSetLike(result.scope) ? result.scope : []);
      for (const name of excluded) {
        scope.add(name);
      }

      if (!missing.length) {
        return { ...result, scope };
      }

      const tags = [...(result.tags || []), ...missing];
      this.sortTags(tags);
      return { ...result, tags, scope };
    };

    proto.componentDidUpdate = function (prevProps, prevState) {
      if (originals.componentDidUpdate) {
        originals.componentDidUpdate.call(this, prevProps, prevState);
      }
      const targetWin = findWindowForTagSelector(this);
      if (targetWin) {
        attachTagSelectorInstance(this, targetWin);
        scheduleSyncExcludedTagStyles(targetWin, this);
      }
    };
  }
}

function injectStyles(doc) {
  if (doc.getElementById(STYLE_ID)) {
    return;
  }
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    :is(${TAG_SELECTOR_MATCH}) .tag-selector-item.${EXCLUDED_CLASS},
    :is(${TAG_SELECTOR_MATCH}) .tag-selector-item.${EXCLUDED_CLASS}.colored {
      color: #ffffff !important;
      background-color: #d93025 !important;
      font-weight: 600 !important;
      opacity: 1 !important;
      cursor: pointer !important;
    }
    :is(${TAG_SELECTOR_MATCH}) .tag-selector-item.${EXCLUDED_CLASS}:hover,
    :is(${TAG_SELECTOR_MATCH}) .tag-selector-item.${EXCLUDED_CLASS}.colored:hover {
      background-color: #b3261e !important;
    }
    :is(${TAG_SELECTOR_MATCH}) .tag-selector-item.${EXCLUDED_CLASS}.colored::before {
      background-color: #ffffff !important;
      border-color: #ffffff !important;
    }
  `;
  (doc.head || doc.documentElement).appendChild(style);
}

function observeTagSelectorElement(win, tagSelectorEl) {
  const state = patchedWindows.get(win);
  if (
    !state ||
    !tagSelectorEl ||
    state.observers.has(tagSelectorEl) ||
    typeof win.MutationObserver !== "function"
  ) {
    return;
  }
  const observer = new win.MutationObserver(() => {
    const ts = findTagSelectorForElement(tagSelectorEl, win);
    syncExcludedTagStylesForElement(tagSelectorEl, ts);
  });
  observer.observe(tagSelectorEl, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class"],
  });
  state.observers.set(tagSelectorEl, observer);
}

function patchWindow(win) {
  if (!win) {
    return;
  }
  patchCollectionTreeRow();
  patchTagSelectorClass(win);

  if (patchedWindows.has(win)) {
    for (const ts of getAllTagSelectorsInWindow(win)) {
      attachTagSelectorInstance(ts, win);
      syncExcludedTagStyles(win, ts);
    }
    return;
  }

  const doc = win.document;
  if (!doc) {
    return;
  }

  injectStyles(doc);

  const tagMenu = doc.getElementById("tag-menu");
  if (!tagMenu) {
    return;
  }

  const separator = doc.createXULElement("menuseparator");
  separator.id = MENU_SEP_ID;

  const menuItem = doc.createXULElement("menuitem");
  menuItem.id = MENU_ITEM_ID;
  menuItem.setAttribute("type", "checkbox");
  menuItem.setAttribute("label", "no tag");

  let lastContextTagName = null;
  let lastContextTagSelector = null;

  const onTagContextCapture = (ev) => {
    const itemEl = ev.target?.closest?.(".tag-selector-item");
    const containerEl = itemEl?.closest?.(TAG_SELECTOR_MATCH);
    if (!itemEl || !containerEl) {
      lastContextTagName = null;
      lastContextTagSelector = null;
      return;
    }
    const tagName = getTagNameFromElement(itemEl);
    const ts = findTagSelectorForElement(containerEl, win);
    lastContextTagName = tagName || null;
    lastContextTagSelector = ts || null;
    if (ts && tagName) {
      ts.contextTag = { ...(ts.contextTag || {}), name: tagName };
    }
  };

  const onTagMouseDownCapture = (ev) => {
    if (ev.button !== 1) {
      return;
    }
    const itemEl = ev.target?.closest?.(".tag-selector-item");
    const containerEl = itemEl?.closest?.(TAG_SELECTOR_MATCH);
    if (!itemEl || !containerEl) {
      return;
    }
    // Prevent Windows middle-click autoscroll on tag items
    ev.preventDefault();
    ev.stopPropagation();
  };

  const onTagAuxClickCapture = (ev) => {
    if (ev.button !== 1) {
      return;
    }
    const itemEl = ev.target?.closest?.(".tag-selector-item");
    const containerEl = itemEl?.closest?.(TAG_SELECTOR_MATCH);
    if (!itemEl || !containerEl) {
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    const tagName = getTagNameFromElement(itemEl);
    const ts = findTagSelectorForElement(containerEl, win);
    toggleExcludedTag(win, ts, tagName);
  };

  const onPopupShowing = (ev) => {
    if (ev?.target && ev.target !== tagMenu) {
      return;
    }
    const ts = lastContextTagSelector || win.ZoteroPane?.tagSelector;
    if (ts) {
      attachTagSelectorInstance(ts, win);
    }
    const tagName = lastContextTagName || ts?.contextTag?.name || "";
    const excluded = getExcludedTags(ts);
    const isExcluded = Boolean(tagName && excluded.has(tagName));
    menuItem.disabled = !tagName;
    menuItem.checked = isExcluded;
    if (isExcluded) {
      menuItem.setAttribute("checked", "true");
    } else {
      menuItem.removeAttribute("checked");
    }
  };

  const onCommand = (ev) => {
    ev.stopPropagation();
    const ts = lastContextTagSelector || win.ZoteroPane?.tagSelector;
    const tagName = lastContextTagName || ts?.contextTag?.name || "";
    lastContextTagName = null;
    lastContextTagSelector = null;
    toggleExcludedTag(win, ts, tagName);
  };

  tagMenu.addEventListener("popupshowing", onPopupShowing);
  menuItem.addEventListener("command", onCommand);
  tagMenu.appendChild(separator);
  tagMenu.appendChild(menuItem);

  doc.addEventListener("contextmenu", onTagContextCapture, true);
  doc.addEventListener("mousedown", onTagMouseDownCapture, true);
  doc.addEventListener("auxclick", onTagAuxClickCapture, true);

  patchedWindows.set(win, {
    doc,
    tagMenu,
    separator,
    menuItem,
    onPopupShowing,
    onCommand,
    onTagContextCapture,
    onTagMouseDownCapture,
    onTagAuxClickCapture,
    observers: new Map(),
  });

  for (const el of doc.querySelectorAll(TAG_SELECTOR_MATCH)) {
    observeTagSelectorElement(win, el);
  }
  for (const ts of getAllTagSelectorsInWindow(win)) {
    attachTagSelectorInstance(ts, win);
    syncExcludedTagStyles(win, ts);
  }
}

function unpatchWindow(win) {
  const state = patchedWindows.get(win);
  if (!state) {
    return;
  }
  patchedWindows.delete(win);

  for (const observer of state.observers.values()) {
    observer.disconnect();
  }
  state.observers.clear();

  state.doc?.removeEventListener("contextmenu", state.onTagContextCapture, true);
  state.doc?.removeEventListener("mousedown", state.onTagMouseDownCapture, true);
  state.doc?.removeEventListener("auxclick", state.onTagAuxClickCapture, true);
  state.tagMenu?.removeEventListener("popupshowing", state.onPopupShowing);
  state.menuItem?.removeEventListener("command", state.onCommand);
  state.menuItem?.remove();
  state.separator?.remove();
  state.doc?.getElementById(STYLE_ID)?.remove();

  for (const ts of getAllTagSelectorsInWindow(win)) {
    const meta = patchedTagSelectors.get(ts);
    if (meta?.origHandleTagSelected) {
      ts.handleTagSelected = meta.origHandleTagSelected;
    }
    if (meta?.origHandleTagContext) {
      ts.handleTagContext = meta.origHandleTagContext;
    }
    patchedTagSelectors.delete(ts);

    const hadExcluded = ts._excludedTags?.size > 0;
    ts._excludedTags?.clear();
    syncExcludedTagStyles(win, ts);
    if (hadExcluded) {
      if (typeof ts.props?.onSelection === "function") {
        void ts.props.onSelection(ts.getTagSelection());
      } else if (win.ZoteroPane?.updateTagFilter) {
        void win.ZoteroPane.updateTagFilter();
      }
    }
  }
}

function unpatchCore() {
  const rowProto = Zotero?.CollectionTreeRow?.prototype;
  if (rowProto) {
    if (origCollectionRowSetTags) {
      rowProto.setTags = origCollectionRowSetTags;
    }
    if (origCollectionRowGetSearchObject) {
      rowProto.getSearchObject = origCollectionRowGetSearchObject;
    }
    if (origCollectionRowIsSearchMode) {
      rowProto.isSearchMode = origCollectionRowIsSearchMode;
    }
  }
  origCollectionRowSetTags = null;
  origCollectionRowGetSearchObject = null;
  origCollectionRowIsSearchMode = null;

  for (const [TagSelector, originals] of patchedTagSelectorClasses.entries()) {
    const tsProto = TagSelector?.prototype;
    if (TagSelector && tsProto) {
      if (originals.init) {
        TagSelector.init = originals.init;
      }
      if (originals.getTagsAndScope) {
        tsProto.getTagsAndScope = originals.getTagsAndScope;
      }
      if (originals.getTagSelection) {
        tsProto.getTagSelection = originals.getTagSelection;
      }
      if (originals.clearTagSelection) {
        tsProto.clearTagSelection = originals.clearTagSelection;
      }
      if (originals.deselectAll) {
        tsProto.deselectAll = originals.deselectAll;
      }
      if (originals.componentDidUpdate) {
        tsProto.componentDidUpdate = originals.componentDidUpdate;
      }
    }
  }
  patchedTagSelectorClasses.clear();
}

async function startup() {
  if (typeof Zotero === "undefined") {
    return;
  }
  if (Zotero.initializationPromise) {
    await Zotero.initializationPromise;
  }
  patchCollectionTreeRow();
  for (const win of Zotero.getMainWindows()) {
    patchWindow(win);
  }
}

function shutdown() {
  for (const win of [...patchedWindows.keys()]) {
    unpatchWindow(win);
  }
  unpatchCore();
}

function onMainWindowLoad({ window }) {
  patchWindow(window);
}

function onMainWindowUnload({ window }) {
  unpatchWindow(window);
}

function onLibraryViewLoad({ window, libraryView }) {
  patchWindow(window);
  if (libraryView?.tagSelector) {
    attachTagSelectorInstance(
      libraryView.tagSelector,
      window,
      libraryView.getElement?.("zotero-tag-selector") || null
    );
    syncExcludedTagStyles(window, libraryView.tagSelector);
  }
}

function onLibraryViewUnload({ window, libraryView }) {
  const state = patchedWindows.get(window);
  const el = libraryView?.getElement?.("zotero-tag-selector");
  if (state && el) {
    state.observers.get(el)?.disconnect();
    state.observers.delete(el);
  }
  if (libraryView?.tagSelector) {
    patchedTagSelectors.delete(libraryView.tagSelector);
  }
}

function install() {}
function uninstall() {}
