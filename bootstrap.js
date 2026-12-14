/* global Zotero */

"use strict";

const MENU_ITEM_ID = "zotero-tag-boolean-no-tag";
const MENU_SEP_ID = "zotero-tag-boolean-separator";
const STYLE_ID = "zotero-tag-boolean-style";
const EXCLUDED_CLASS = "zotero-tag-excluded";

const patchedWindows = new Map();
const patchedTagSelectors = new WeakMap();

let origCollectionRowSetTags = null;
let origCollectionRowGetSearchObject = null;
let origCollectionRowIsSearchMode = null;
let origTagSelectorInit = null;
let origTagSelectorGetTagsAndScope = null;
let origTagSelectorGetTagSelection = null;
let origTagSelectorClearTagSelection = null;
let origTagSelectorDeselectAll = null;
let origTagSelectorComponentDidUpdate = null;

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

function syncExcludedTagStyles(win) {
  const doc = win?.document;
  if (!doc) {
    return;
  }
  const excluded = getExcludedTags(win.ZoteroPane?.tagSelector);
  const items = doc.querySelectorAll("#zotero-tag-selector .tag-selector-item");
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

function scheduleSyncExcludedTagStyles(win) {
  syncExcludedTagStyles(win);
  if (typeof win?.requestAnimationFrame === "function") {
    win.requestAnimationFrame(() => syncExcludedTagStyles(win));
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
  scheduleSyncExcludedTagStyles(win);
}

function attachTagSelectorInstance(tagSelector, win) {
  if (!tagSelector || patchedTagSelectors.has(tagSelector)) {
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
    if (win.ZoteroPane?.tagSelector === tagSelector) {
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
    } else if (this.ref?.libraryID !== undefined && this.ref?.libraryID !== null) {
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

function patchTagSelectorClass() {
  const TagSelector = Zotero?.TagSelector;
  const proto = TagSelector?.prototype;
  if (!TagSelector || !proto || origTagSelectorGetTagsAndScope) {
    return;
  }

  origTagSelectorInit = TagSelector.init;
  origTagSelectorGetTagsAndScope = proto.getTagsAndScope;
  origTagSelectorGetTagSelection = proto.getTagSelection;
  origTagSelectorClearTagSelection = proto.clearTagSelection;
  origTagSelectorDeselectAll = proto.deselectAll;
  origTagSelectorComponentDidUpdate = proto.componentDidUpdate;

  TagSelector.init = async function (domEl, opts) {
    const instance = await origTagSelectorInit.call(this, domEl, opts);
    const win = domEl?.ownerDocument?.defaultView || findWindowForTagSelector(instance);
    if (instance && win) {
      attachTagSelectorInstance(instance, win);
      syncExcludedTagStyles(win);
    }
    return instance;
  };

  proto.getTagSelection = function () {
    const selected = origTagSelectorGetTagSelection.call(this);
    const result = new Set(isSetLike(selected) ? selected : []);
    result._excludedTags = new Set(getExcludedTags(this));
    return result;
  };

  proto.clearTagSelection = function () {
    getExcludedTags(this).clear();
    origTagSelectorClearTagSelection.call(this);
    const win = findWindowForTagSelector(this);
    if (win) {
      syncExcludedTagStyles(win);
    }
  };

  proto.deselectAll = function () {
    getExcludedTags(this).clear();
    origTagSelectorDeselectAll.call(this);
    const win = findWindowForTagSelector(this);
    if (win) {
      syncExcludedTagStyles(win);
    }
  };

  proto.getTagsAndScope = async function () {
    const result = await origTagSelectorGetTagsAndScope.call(this);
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
    if (origTagSelectorComponentDidUpdate) {
      origTagSelectorComponentDidUpdate.call(this, prevProps, prevState);
    }
    const win = findWindowForTagSelector(this);
    if (win) {
      attachTagSelectorInstance(this, win);
      scheduleSyncExcludedTagStyles(win);
    }
  };
}

function injectStyles(doc) {
  if (doc.getElementById(STYLE_ID)) {
    return;
  }
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    #zotero-tag-selector .tag-selector-item.${EXCLUDED_CLASS},
    #zotero-tag-selector .tag-selector-item.${EXCLUDED_CLASS}.colored {
      color: #ffffff !important;
      background-color: #d93025 !important;
      font-weight: 600 !important;
      opacity: 1 !important;
      cursor: pointer !important;
    }
    #zotero-tag-selector .tag-selector-item.${EXCLUDED_CLASS}:hover,
    #zotero-tag-selector .tag-selector-item.${EXCLUDED_CLASS}.colored:hover {
      background-color: #b3261e !important;
    }
    #zotero-tag-selector .tag-selector-item.${EXCLUDED_CLASS}.colored::before {
      background-color: #ffffff !important;
      border-color: #ffffff !important;
    }
  `;
  (doc.head || doc.documentElement).appendChild(style);
}

function patchWindow(win) {
  if (!win || patchedWindows.has(win)) {
    return;
  }
  const doc = win.document;
  if (!doc) {
    return;
  }

  patchCollectionTreeRow();
  patchTagSelectorClass();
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

  const onTagContextCapture = (ev) => {
    const itemEl = ev.target?.closest?.(".tag-selector-item");
    if (!itemEl) {
      lastContextTagName = null;
      return;
    }
    const tagName = getTagNameFromElement(itemEl);
    lastContextTagName = tagName || null;
    const ts = win.ZoteroPane?.tagSelector;
    if (ts && tagName) {
      ts.contextTag = { ...(ts.contextTag || {}), name: tagName };
    }
  };

  const onTagMouseDownCapture = (ev) => {
    if (ev.button !== 1) {
      return;
    }
    const itemEl = ev.target?.closest?.(".tag-selector-item");
    if (!itemEl) {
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
    if (!itemEl) {
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    const tagName = getTagNameFromElement(itemEl);
    const ts = win.ZoteroPane?.tagSelector;
    toggleExcludedTag(win, ts, tagName);
  };

  const onPopupShowing = (ev) => {
    if (ev?.target && ev.target !== tagMenu) {
      return;
    }
    const ts = win.ZoteroPane?.tagSelector;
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
    const ts = win.ZoteroPane?.tagSelector;
    const tagName = lastContextTagName || ts?.contextTag?.name || "";
    lastContextTagName = null;
    toggleExcludedTag(win, ts, tagName);
  };

  tagMenu.addEventListener("popupshowing", onPopupShowing);
  menuItem.addEventListener("command", onCommand);
  tagMenu.appendChild(separator);
  tagMenu.appendChild(menuItem);

  const tagSelectorEl = doc.getElementById("zotero-tag-selector");
  let observer = null;
  if (tagSelectorEl) {
    tagSelectorEl.addEventListener("contextmenu", onTagContextCapture, true);
    tagSelectorEl.addEventListener("mousedown", onTagMouseDownCapture, true);
    tagSelectorEl.addEventListener("auxclick", onTagAuxClickCapture, true);
    if (typeof win.MutationObserver === "function") {
      observer = new win.MutationObserver(() => syncExcludedTagStyles(win));
      observer.observe(tagSelectorEl, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["class"],
      });
    }
  }

  patchedWindows.set(win, {
    tagMenu,
    tagSelectorEl,
    separator,
    menuItem,
    onPopupShowing,
    onCommand,
    onTagContextCapture,
    onTagMouseDownCapture,
    onTagAuxClickCapture,
    observer,
  });

  if (win.ZoteroPane?.tagSelector) {
    attachTagSelectorInstance(win.ZoteroPane.tagSelector, win);
    syncExcludedTagStyles(win);
  }
}

function unpatchWindow(win) {
  const state = patchedWindows.get(win);
  if (!state) {
    return;
  }
  patchedWindows.delete(win);

  state.observer?.disconnect();
  state.tagSelectorEl?.removeEventListener(
    "contextmenu",
    state.onTagContextCapture,
    true
  );
  state.tagSelectorEl?.removeEventListener(
    "mousedown",
    state.onTagMouseDownCapture,
    true
  );
  state.tagSelectorEl?.removeEventListener(
    "auxclick",
    state.onTagAuxClickCapture,
    true
  );
  state.tagMenu?.removeEventListener("popupshowing", state.onPopupShowing);
  state.menuItem?.removeEventListener("command", state.onCommand);
  state.menuItem?.remove();
  state.separator?.remove();
  win.document?.getElementById(STYLE_ID)?.remove();

  const ts = win.ZoteroPane?.tagSelector;
  if (ts) {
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
    syncExcludedTagStyles(win);
    if (hadExcluded && win.ZoteroPane?.updateTagFilter) {
      void win.ZoteroPane.updateTagFilter();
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

  const TagSelector = Zotero?.TagSelector;
  const tsProto = TagSelector?.prototype;
  if (TagSelector && tsProto) {
    if (origTagSelectorInit) {
      TagSelector.init = origTagSelectorInit;
    }
    if (origTagSelectorGetTagsAndScope) {
      tsProto.getTagsAndScope = origTagSelectorGetTagsAndScope;
    }
    if (origTagSelectorGetTagSelection) {
      tsProto.getTagSelection = origTagSelectorGetTagSelection;
    }
    if (origTagSelectorClearTagSelection) {
      tsProto.clearTagSelection = origTagSelectorClearTagSelection;
    }
    if (origTagSelectorDeselectAll) {
      tsProto.deselectAll = origTagSelectorDeselectAll;
    }
    if (origTagSelectorComponentDidUpdate) {
      tsProto.componentDidUpdate = origTagSelectorComponentDidUpdate;
    }
  }
  origTagSelectorInit = null;
  origTagSelectorGetTagsAndScope = null;
  origTagSelectorGetTagSelection = null;
  origTagSelectorClearTagSelection = null;
  origTagSelectorDeselectAll = null;
  origTagSelectorComponentDidUpdate = null;
}

async function startup() {
  if (typeof Zotero === "undefined") {
    return;
  }
  if (Zotero.initializationPromise) {
    await Zotero.initializationPromise;
  }
  patchCollectionTreeRow();
  patchTagSelectorClass();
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

function install() {}
function uninstall() {}
