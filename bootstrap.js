/* global Zotero */

"use strict";

var origGetSearch = null;
var origHasOpenQuote = null;

/**
 * Extract `#tag`, `-#tag`, `#"tag with spaces"`, and `-#"tag with spaces"`
 * tokens from a quick-search query string, returning the remaining text.
 *
 * Only tokens at the beginning of the string or preceded by whitespace are
 * treated as tag operators so literals such as `C#` or URL fragments remain
 * untouched.
 *
 * @param {string} rawQuery
 * @returns {{ includeTags: string[], excludeTags: string[], cleanText: string }}
 */
function parseTagQuery(rawQuery) {
  const includeTags = [];
  const excludeTags = [];

  if (!rawQuery || typeof rawQuery !== "string") {
    return { includeTags, excludeTags, cleanText: "" };
  }

  const seenInclude = new Set();
  const seenExclude = new Set();
  const regex = /(^|\s)(-?)#(?:"([^"]+)"|'([^']+)'|([^\s]+))/g;

  const cleanText = rawQuery
    .replace(regex, (_, leading, neg, dQuoted, sQuoted, plain) => {
      const tag = (dQuoted ?? sQuoted ?? plain ?? "").trim();
      if (tag) {
        if (neg === "-") {
          if (!seenExclude.has(tag)) {
            seenExclude.add(tag);
            excludeTags.push(tag);
          }
        } else if (!seenInclude.has(tag)) {
          seenInclude.add(tag);
          includeTags.push(tag);
        }
      }
      return leading;
    })
    .replace(/\s+/g, " ")
    .trim();

  return { includeTags, excludeTags, cleanText };
}

/**
 * Patch Zotero 10's `Zotero.SearchQuery` so quick-search inputs containing
 * `#tag` / `-#tag` evaluate boolean tag inclusion/exclusion and keep any
 * remaining free text scoped to `quicksearch-titleCreatorYear`.
 */
function patchSearchQuery() {
  if (!Zotero?.SearchQuery || origGetSearch) {
    return;
  }

  origGetSearch = Zotero.SearchQuery.getSearch;
  origHasOpenQuote = Zotero.SearchQuery.hasOpenQuote;

  Zotero.SearchQuery.hasOpenQuote = function (text) {
    return (
      origHasOpenQuote.call(this, text) ||
      /(?:^|\s)-?#(?:"[^"]*$|'[^']*$)/.test(text || "")
    );
  };

  Zotero.SearchQuery.getSearch = function (query, options = {}) {
    const { includeTags, excludeTags, cleanText } = parseTagQuery(query);
    if (!includeTags.length && !excludeTags.length) {
      return origGetSearch.call(this, query, options);
    }

    const { libraryID } = options;
    const parsed = cleanText
      ? this.parse(cleanText)
      : { tree: null, text: "" };

    const tagChildren = [
      ...includeTags.map((tag) => ({
        condition: "tag",
        operator: "is",
        value: tag,
      })),
      ...excludeTags.map((tag) => ({
        condition: "tag",
        operator: "isNot",
        value: tag,
      })),
    ];

    let combinedTree;
    if (!parsed.tree) {
      combinedTree = { joinMode: "all", children: tagChildren };
    } else if (parsed.tree.joinMode === "all") {
      combinedTree = {
        joinMode: "all",
        children: [...parsed.tree.children, ...tagChildren],
      };
    } else {
      combinedTree = {
        joinMode: "all",
        children: [parsed.tree, ...tagChildren],
      };
    }

    let resultLevel = "item";
    const pins = combinedTree.children.filter(
      (child) =>
        !child.children &&
        child.condition === "itemType" &&
        child.operator === "is" &&
        ["attachment", "note", "annotation"].includes(child.value)
    );
    if (pins.length && new Set(pins.map((pin) => pin.value)).size === 1) {
      resultLevel = pins[0].value;
      combinedTree = {
        ...combinedTree,
        children: combinedTree.children.filter((child) => !pins.includes(child)),
      };
    }

    const search = new Zotero.Search();
    if (libraryID) {
      search.libraryID = libraryID;
    }
    search.addCondition("resultLevel", resultLevel);
    this.addToSearch(search, combinedTree);

    if (parsed.text) {
      search.addCondition("quicksearch-titleCreatorYear", "contains", parsed.text);
    }

    return search;
  };
}

function unpatchSearchQuery() {
  if (Zotero?.SearchQuery) {
    if (origGetSearch) {
      Zotero.SearchQuery.getSearch = origGetSearch;
    }
    if (origHasOpenQuote) {
      Zotero.SearchQuery.hasOpenQuote = origHasOpenQuote;
    }
  }
  origGetSearch = null;
  origHasOpenQuote = null;
}

async function startup() {
  if (typeof Zotero === "undefined") {
    return;
  }
  if (Zotero.initializationPromise) {
    await Zotero.initializationPromise;
  }
  patchSearchQuery();
}

function shutdown() {
  unpatchSearchQuery();
}

function install() {}
function uninstall() {}
function onMainWindowLoad() {}
function onMainWindowUnload() {}
