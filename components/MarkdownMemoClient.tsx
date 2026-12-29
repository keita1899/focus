"use client";

import { createAppStateSaver } from "../lib/app-state-saver";

import {
  ChangeEvent,
  Children,
  KeyboardEvent,
  ReactNode,
  ReactElement,
  cloneElement,
  isValidElement,
  useEffect,
  useRef,
  useState,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type RoadmapViewMode = "split" | "preview" | "memo";
type RoadmapBlock = {
  id: string;
  title: string;
  markdown: string;
  viewMode: RoadmapViewMode;
  year?: number;
  displayTitle?: string;
};
type MarkdownSection = {
  id: string;
  level: number;
  title: string;
  lineNumber: number;
  contentLines: string[];
  children: MarkdownSection[];
};
type ChecklistItem = {
  checked: boolean;
  children: ChecklistItem[];
  indent: number;
  lineNumber: number;
  text: string;
};
type OrderedListLine = {
  indentWidth: number;
  number: number;
};

const memoStorageKey = "roadmap-markdown-v1";
const annualRoadmapTitlePrefix = "__annual-roadmap__:";
const defaultMemoMarkdown = `# ロードマップ

- 
`;

const viewModes: { key: RoadmapViewMode; icon: string; label: string }[] = [
  { key: "split", icon: "▥", label: "編集とプレビュー" },
  { key: "preview", icon: "◧", label: "プレビュー" },
  { key: "memo", icon: "✎", label: "編集" },
];

function createRoadmapId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getIndentWidth(value: string) {
  return value.replace(/\t/g, "    ").length;
}

function getOrderedListLine(line: string): OrderedListLine | null {
  const match = line.match(/^(\s*)(\d+)\.\s+/);
  if (!match) return null;

  return {
    indentWidth: getIndentWidth(match[1]),
    number: Number(match[2]),
  };
}

function getListLineIndentWidth(line: string) {
  const match = line.match(/^(\s*)(?:[-*+]|\d+\.)\s+/);
  return match ? getIndentWidth(match[1]) : null;
}

function findLineIndexAt(markdown: string, position: number) {
  const safePosition = Math.max(0, Math.min(position, markdown.length));
  return markdown.slice(0, safePosition).split("\n").length - 1;
}

function canStayInOrderedList(line: string, targetIndentWidth: number) {
  if (!line.trim()) return false;
  const orderedLine = getOrderedListLine(line);
  if (orderedLine) {
    return orderedLine.indentWidth >= targetIndentWidth;
  }
  const indentMatch = line.match(/^(\s*)/);
  const indentWidth = getIndentWidth(indentMatch?.[1] || "");
  return indentWidth > targetIndentWidth;
}

export function normalizeOrderedListAt(markdown: string, position: number) {
  const lines = markdown.split("\n");
  const initialLineIndex = findLineIndexAt(markdown, position);
  let targetLineIndex = initialLineIndex;
  let targetLine = getOrderedListLine(lines[targetLineIndex] || "");

  if (!targetLine) {
    targetLineIndex = initialLineIndex - 1;
    targetLine = getOrderedListLine(lines[targetLineIndex] || "");
  }

  if (!targetLine) {
    targetLineIndex = initialLineIndex + 1;
    targetLine = getOrderedListLine(lines[targetLineIndex] || "");
  }

  if (!targetLine) return markdown;

  let listStart = targetLineIndex;
  while (
    listStart > 0 &&
    canStayInOrderedList(lines[listStart - 1], targetLine.indentWidth)
  ) {
    listStart -= 1;
  }

  let listEnd = targetLineIndex;
  while (
    listEnd + 1 < lines.length &&
    canStayInOrderedList(lines[listEnd + 1], targetLine.indentWidth)
  ) {
    listEnd += 1;
  }

  const nextNumbers = new Map<number, number>();

  const nextLines = lines.map((line, index) => {
    if (index < listStart || index > listEnd) return line;
    const orderedLine = getOrderedListLine(line);
    const listLineIndentWidth = getListLineIndentWidth(line);

    if (!orderedLine) {
      if (listLineIndentWidth !== null) {
        [...nextNumbers.keys()].forEach((indentWidth) => {
          if (indentWidth >= listLineIndentWidth) {
            nextNumbers.delete(indentWidth);
          }
        });
      }
      return line;
    }

    [...nextNumbers.keys()].forEach((indentWidth) => {
      if (indentWidth > orderedLine.indentWidth) {
        nextNumbers.delete(indentWidth);
      }
    });

    const nextNumber = nextNumbers.get(orderedLine.indentWidth) || 1;
    nextNumbers.set(orderedLine.indentWidth, nextNumber + 1);

    const renumberedLine = line.replace(
      /^(\s*)\d+(\.\s+)/,
      (_match, indent: string, markerEnd: string) =>
        `${indent}${nextNumber}${markerEnd}`,
    );
    return renumberedLine;
  });

  return nextLines.join("\n");
}

function getLineStart(markdown: string, lineIndex: number) {
  if (lineIndex <= 0) return 0;
  let currentIndex = 0;
  let currentLine = 0;

  while (currentLine < lineIndex && currentIndex < markdown.length) {
    const nextBreak = markdown.indexOf("\n", currentIndex);
    if (nextBreak === -1) return markdown.length;
    currentIndex = nextBreak + 1;
    currentLine += 1;
  }

  return currentIndex;
}

function getCursorPositionForLine(
  markdown: string,
  lineIndex: number,
  columnOffset: number,
) {
  const lineStart = getLineStart(markdown, lineIndex);
  const nextBreak = markdown.indexOf("\n", lineStart);
  const lineEnd = nextBreak === -1 ? markdown.length : nextBreak;
  return Math.max(lineStart, Math.min(lineStart + columnOffset, lineEnd));
}

export function normalizeOrderedListAfterDeletion(
  previousMarkdown: string,
  nextMarkdown: string,
  cursorPosition: number,
) {
  if (nextMarkdown.length >= previousMarkdown.length) {
    return {
      markdown: nextMarkdown,
      cursorPosition,
    };
  }

  const nextLineIndex = findLineIndexAt(nextMarkdown, cursorPosition);
  const nextLineStart = nextMarkdown.lastIndexOf("\n", cursorPosition - 1) + 1;
  const columnOffset = cursorPosition - nextLineStart;
  const normalizedMarkdown = normalizeOrderedListAt(nextMarkdown, cursorPosition);

  return {
    markdown: normalizedMarkdown,
    cursorPosition: getCursorPositionForLine(
      normalizedMarkdown,
      nextLineIndex,
      columnOffset,
    ),
  };
}

export function handleMarkdownEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>, onChange: (markdown: string) => void) {
  if (event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229 || event.metaKey || event.ctrlKey || event.altKey) return;
  const markdown = event.currentTarget.value;
  const textarea = event.currentTarget;
  const cursorStart = textarea.selectionStart;
  const cursorEnd = textarea.selectionEnd;
  const lineStart = markdown.lastIndexOf("\n", cursorStart - 1) + 1;
  const lineEndIndex = markdown.indexOf("\n", cursorStart);
  const lineEnd = lineEndIndex === -1 ? markdown.length : lineEndIndex;
  const currentLine = markdown.slice(lineStart, cursorStart);

  if (event.key === "Tab") {
    event.preventDefault();
    const selectionStartLine = markdown.lastIndexOf("\n", cursorStart - 1) + 1;
    const selectionEndLineEndIndex = markdown.indexOf("\n", cursorEnd);
    const selectionEndLineEnd =
      selectionEndLineEndIndex === -1 ? markdown.length : selectionEndLineEndIndex;
    const selectedBlock = markdown.slice(selectionStartLine, selectionEndLineEnd);
    const lines = selectedBlock.split("\n");
    const shouldHandleBlock = cursorStart !== cursorEnd || lines.length > 1;

    if (shouldHandleBlock) {
      const updatedLines = lines.map((line) =>
        event.shiftKey ? line.replace(/^ {1,4}/, "") : `    ${line}`,
      );
      const nextBlock = updatedLines.join("\n");
      let nextMarkdown =
        markdown.slice(0, selectionStartLine) +
        nextBlock +
        markdown.slice(selectionEndLineEnd);
      nextMarkdown = normalizeOrderedListAt(nextMarkdown, selectionStartLine);
      const cursorDelta = nextBlock.length - selectedBlock.length;
      onChange(nextMarkdown);
      requestAnimationFrame(() => {
        textarea.setSelectionRange(
          Math.max(selectionStartLine, cursorStart + (event.shiftKey ? 0 : 4)),
          Math.max(selectionStartLine, cursorEnd + cursorDelta),
        );
      });
      return;
    }

    if (event.shiftKey) {
      const line = markdown.slice(lineStart, lineEnd);
      const nextLine = line.replace(/^ {1,4}/, "");
      const removed = line.length - nextLine.length;
      if (removed === 0) return;
      let nextMarkdown =
        markdown.slice(0, lineStart) + nextLine + markdown.slice(lineEnd);
      nextMarkdown = normalizeOrderedListAt(nextMarkdown, lineStart);
      const nextCursor = Math.max(lineStart, cursorStart - removed);
      onChange(nextMarkdown);
      requestAnimationFrame(() => {
        textarea.setSelectionRange(nextCursor, nextCursor);
      });
      return;
    }

    const insertion = "    ";
    let nextMarkdown =
      markdown.slice(0, lineStart) +
      insertion +
      markdown.slice(lineStart);
    const nextCursor = cursorStart + insertion.length;
    nextMarkdown = normalizeOrderedListAt(nextMarkdown, nextCursor);
    onChange(nextMarkdown);
    requestAnimationFrame(() => {
      textarea.setSelectionRange(nextCursor, nextCursor);
    });
    return;
  }

  if (event.key !== "Enter") return;

  const emptyListMatch = currentLine.match(
    /^(\s*)([-*+]|\d+\.|[-*+]\s+\[(?: |x|X)\])\s*$/,
  );

  if (emptyListMatch) {
    event.preventDefault();
    const isEmptyOrderedListItem = /^\s*\d+\.\s*$/.test(currentLine);
    const removalEnd =
      isEmptyOrderedListItem && markdown[cursorEnd] === "\n"
        ? cursorEnd + 1
        : cursorEnd;
    let nextMarkdown =
      markdown.slice(0, lineStart) + markdown.slice(removalEnd);
    if (isEmptyOrderedListItem) {
      nextMarkdown = normalizeOrderedListAt(nextMarkdown, lineStart);
    }
    onChange(nextMarkdown);
    requestAnimationFrame(() => {
      textarea.setSelectionRange(lineStart, lineStart);
    });
    return;
  }

  const checklistMatch = currentLine.match(/^(\s*)[-*+]\s+\[( |x|X)\]\s+.+$/);
  const unorderedMatch = currentLine.match(/^(\s*)([-*+])\s+.+$/);
  const orderedMatch = currentLine.match(/^(\s*)(\d+)\.\s+.+$/);
  let nextPrefix = "";

  if (checklistMatch) {
    nextPrefix = `${checklistMatch[1]}- [ ] `;
  } else if (orderedMatch) {
    nextPrefix = `${orderedMatch[1]}${Number(orderedMatch[2]) + 1}. `;
  } else if (unorderedMatch) {
    nextPrefix = `${unorderedMatch[1]}${unorderedMatch[2]} `;
  } else {
    return;
  }

  event.preventDefault();
  const insertion = `\n${nextPrefix}`;
  let nextMarkdown =
    markdown.slice(0, cursorStart) + insertion + markdown.slice(cursorEnd);
  const nextCursor = cursorStart + insertion.length;
  if (orderedMatch) {
    nextMarkdown = normalizeOrderedListAt(nextMarkdown, nextCursor);
  }
  onChange(nextMarkdown);
  requestAnimationFrame(() => {
    textarea.setSelectionRange(nextCursor, nextCursor);
  });
}

export function handleMarkdownEditorChange(event: ChangeEvent<HTMLTextAreaElement>, previous: string, onChange: (markdown: string) => void) {
  const textarea = event.currentTarget;
  const text = textarea.value;
  if ((event.nativeEvent as InputEvent).isComposing) {
    onChange(text);
    return;
  }
  const { markdown, cursorPosition } = normalizeOrderedListAfterDeletion(previous, text, textarea.selectionStart);
  onChange(markdown);
  if (markdown !== text) requestAnimationFrame(() => textarea.setSelectionRange(cursorPosition, cursorPosition));
}

export function toggleMarkdownChecklist(markdown: string, item: ChecklistItem) {
  if (item.lineNumber < 1) return markdown;
  const lineNumbers = new Set<number>();
  function collect(target: ChecklistItem) {
    lineNumbers.add(target.lineNumber);
    target.children.forEach(collect);
  }
  collect(item);
  const marker = item.checked ? " " : "x";
  return markdown.split("\n").map((line, index) => lineNumbers.has(index + 1)
    ? line.replace(/^(\s*[-*+]\s+\[)( |x|X)(\]\s+)/, (_match, start, _original, end) => `${start}${marker}${end}`)
    : line).join("\n");
}

function createRoadmapBlock(
  markdown: string,
  title: string,
  idPrefix: string,
): RoadmapBlock {
  return {
    id: createRoadmapId(idPrefix),
    title,
    markdown,
    viewMode: "preview",
  };
}

function getAnnualRoadmapMetadata(block: RoadmapBlock) {
  if (typeof block.year === "number" && Number.isInteger(block.year)) return block.year;
  const match = block.title.match(new RegExp(`^${annualRoadmapTitlePrefix}(\\d{4})(?::(.*))?$`));
  if (!match) return undefined;
  try {
    return { year: Number(match[1]), displayTitle: match[2] ? decodeURIComponent(match[2]) : "" };
  } catch {
    return { year: Number(match[1]), displayTitle: "" };
  }
}

function getAnnualRoadmapYear(block: RoadmapBlock) {
  const metadata = getAnnualRoadmapMetadata(block);
  return typeof metadata === "number" ? metadata : metadata?.year;
}

function getAnnualRoadmapDisplayTitle(block: RoadmapBlock) {
  if (typeof block.displayTitle === "string") return block.displayTitle;
  const metadata = getAnnualRoadmapMetadata(block);
  return typeof metadata === "object" ? metadata.displayTitle : "";
}

function getAnnualRoadmapStorageTitle(year: number, displayTitle: string) {
  return `${annualRoadmapTitlePrefix}${year}:${encodeURIComponent(displayTitle)}`;
}

function createAnnualRoadmapBlock(year: number, markdown: string, idPrefix: string): RoadmapBlock {
  return {
    id: createRoadmapId(idPrefix),
    title: getAnnualRoadmapStorageTitle(year, ""),
    markdown,
    viewMode: "preview",
    year,
    displayTitle: "",
  };
}

function normalizeAnnualRoadmapBlocks(blocks: RoadmapBlock[], currentYear: number, defaultMarkdown: string, idPrefix: string) {
  const annualBlocks = new Map<number, RoadmapBlock>();
  const legacyBlocks: RoadmapBlock[] = [];

  blocks.forEach((block) => {
    const year = getAnnualRoadmapYear(block);
    if (year === undefined) {
      legacyBlocks.push(block);
      return;
    }
    if (!annualBlocks.has(year)) {
      const displayTitle = getAnnualRoadmapDisplayTitle(block);
      annualBlocks.set(year, { ...block, title: getAnnualRoadmapStorageTitle(year, displayTitle), year, displayTitle });
    }
  });

  if (legacyBlocks.length > 0 && !annualBlocks.has(currentYear)) {
    const markdown = legacyBlocks
      .map((block) => block.title && block.title !== "ロードマップ" ? `# ${block.title}\n\n${block.markdown}` : block.markdown)
      .join("\n\n");
    annualBlocks.set(currentYear, {
      ...createAnnualRoadmapBlock(currentYear, markdown || defaultMarkdown, idPrefix),
      viewMode: legacyBlocks[0].viewMode,
    });
  }

  if (!annualBlocks.has(currentYear)) annualBlocks.set(currentYear, createAnnualRoadmapBlock(currentYear, defaultMarkdown, idPrefix));
  return [...annualBlocks.values()].sort((left, right) => (left.year || 0) - (right.year || 0));
}

function normalizeRoadmapBlocks(
  value: unknown,
  defaultMarkdown: string,
  defaultTitle: string,
  idPrefix: string,
): RoadmapBlock[] {
  if (value === null || value === undefined) {
    return [createRoadmapBlock(defaultMarkdown, defaultTitle, idPrefix)];
  }

  if (typeof value === "string") {
    try {
      return normalizeRoadmapBlocks(
        JSON.parse(value) as unknown,
        defaultMarkdown,
        defaultTitle,
        idPrefix,
      );
    } catch {
      return [createRoadmapBlock(value, defaultTitle, idPrefix)];
    }
  }

  if (!Array.isArray(value)) {
    return [createRoadmapBlock(defaultMarkdown, defaultTitle, idPrefix)];
  }

  const blocks = value
    .map((item, index): RoadmapBlock | null => {
      if (!item || typeof item !== "object") return null;
      const block = item as Partial<RoadmapBlock>;
      return {
        id: typeof block.id === "string" ? block.id : `${idPrefix}-${index + 1}`,
        title: typeof block.title === "string" ? block.title : defaultTitle,
        markdown:
          typeof block.markdown === "string"
            ? block.markdown
            : defaultMarkdown,
        viewMode:
          block.viewMode === "split" ||
          block.viewMode === "preview" ||
          block.viewMode === "memo"
            ? block.viewMode
            : "preview",
        year: typeof block.year === "number" && Number.isInteger(block.year) ? block.year : undefined,
        displayTitle: typeof block.displayTitle === "string" ? block.displayTitle : undefined,
      };
    })
    .filter((block): block is RoadmapBlock => Boolean(block));

  return blocks.length > 0
    ? blocks
    : [createRoadmapBlock(defaultMarkdown, defaultTitle, idPrefix)];
}

function parseMarkdownSections(markdown: string) {
  const root: MarkdownSection = {
    id: "root",
    level: 0,
    title: "",
    lineNumber: 0,
    contentLines: [],
    children: [],
  };
  const stack = [root];

  markdown.split("\n").forEach((line, index) => {
    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!headingMatch) {
      stack.at(-1)?.contentLines.push(line);
      return;
    }

    const level = headingMatch[1].length;
    const title = headingMatch[2].trim();
    const section: MarkdownSection = {
      id: `${index + 1}-${level}-${title}`,
      level,
      title,
      lineNumber: index + 1,
      contentLines: [],
      children: [],
    };

    while (stack.at(-1) && stack.at(-1)!.level >= level) {
      stack.pop();
    }
    stack.at(-1)?.children.push(section);
    stack.push(section);
  });

  return root;
}

function CollapsibleListItem({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const childArray = Children.toArray(children);
  const nestedListIndexes = new Set(
    childArray.flatMap((child, index) => {
      if (
        isValidElement(child) &&
        (child.type === "ul" || child.type === "ol")
      ) {
        return [index];
      }
      return [];
    }),
  );
  const nestedLists = childArray.filter((_, index) =>
    nestedListIndexes.has(index),
  );
  const content = childArray.filter((_, index) => !nestedListIndexes.has(index));

  if (nestedLists.length === 0) {
    return <li className={className}>{children}</li>;
  }

  return (
    <li className={className}>
      <span className="roadmapListHeading">
        <span className="roadmapListContent">{content}</span>
        <button
          className="roadmapListToggle"
          type="button"
          onClick={() => setIsCollapsed((current) => !current)}
          aria-expanded={!isCollapsed}
        >
          <span aria-hidden="true">{isCollapsed ? "›" : "⌄"}</span>
        </button>
      </span>
      {!isCollapsed && nestedLists}
    </li>
  );
}

function parseChecklistItems(
  lines: { line: string; lineNumber: number }[],
): ChecklistItem[] {
  const root: ChecklistItem[] = [];
  const stack: { children: ChecklistItem[]; indent: number }[] = [
    { children: root, indent: -1 },
  ];

  lines.forEach(({ line, lineNumber }) => {
    const match = line.match(/^(\s*)[-*+]\s+\[( |x|X)\]\s+(.*)$/);
    if (!match) return;

    const indent = match[1].replace(/\t/g, "    ").length;
    const item: ChecklistItem = {
      checked: match[2].toLowerCase() === "x",
      children: [],
      indent,
      lineNumber,
      text: match[3],
    };

    while (stack.at(-1) && stack.at(-1)!.indent >= indent) {
      stack.pop();
    }

    stack.at(-1)?.children.push(item);
    stack.push({ children: item.children, indent });
  });

  return root;
}

function ChecklistTree({
  items,
  onToggleChecklist,
}: {
  items: ChecklistItem[];
  onToggleChecklist: (item: ChecklistItem) => void;
}) {
  return (
    <ul className="roadmapChecklistTree">
      {items.map((item) => (
        <ChecklistTreeItem
          item={item}
          key={item.lineNumber}
          onToggleChecklist={onToggleChecklist}
        />
      ))}
    </ul>
  );
}

function ChecklistTreeItem({
  item,
  onToggleChecklist,
}: {
  item: ChecklistItem;
  onToggleChecklist: (item: ChecklistItem) => void;
}) {
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <li>
      <span
        className={
          item.children.length > 0
            ? "roadmapTaskHeading"
            : "roadmapTaskHeading noToggle"
        }
      >
        <input
          type="checkbox"
          checked={item.checked}
          onChange={() => onToggleChecklist?.(item)}
        />
        <span className="roadmapTaskContent">{item.text}</span>
        {item.children.length > 0 && (
          <button
            className="roadmapListToggle"
            type="button"
            onClick={() => setIsCollapsed((current) => !current)}
            aria-expanded={!isCollapsed}
          >
            <span aria-hidden="true">{isCollapsed ? "›" : "⌄"}</span>
          </button>
        )}
      </span>
      {!isCollapsed && item.children.length > 0 && (
        <ChecklistTree
          items={item.children}
          onToggleChecklist={onToggleChecklist}
        />
      )}
    </li>
  );
}

function MarkdownBlock({
  markdown,
  onToggleChecklist,
  startLine,
}: {
  markdown: string;
  onToggleChecklist?: (item: ChecklistItem) => void;
  startLine: number;
}) {
  if (!markdown.trim()) return null;
  const blocks: ReactNode[] = [];
  let markdownLines: string[] = [];
  let checklistLines: { line: string; lineNumber: number }[] = [];

  function flushMarkdown(key: string) {
    if (markdownLines.length === 0) return;
    blocks.push(
      <ReactMarkdown
        components={{
          li: ({ children, className }) => (
            <CollapsibleListItem className={className}>
              {children}
            </CollapsibleListItem>
          ),
        }}
        key={key}
        remarkPlugins={[remarkGfm]}
      >
        {markdownLines.join("\n")}
      </ReactMarkdown>,
    );
    markdownLines = [];
  }

  function flushChecklist(key: string) {
    if (checklistLines.length === 0) return;
    blocks.push(
      <ChecklistTree
        items={parseChecklistItems(checklistLines)}
        key={key}
        onToggleChecklist={onToggleChecklist || (() => undefined)}
      />,
    );
    checklistLines = [];
  }

  markdown.split("\n").forEach((line, index) => {
    const isChecklistLine = /^\s*[-*+]\s+\[( |x|X)\]\s+/.test(line);
    if (isChecklistLine) {
      flushMarkdown(`markdown-${index}`);
      checklistLines.push({ line, lineNumber: startLine + index });
      return;
    }

    flushChecklist(`checklist-${index}`);
    markdownLines.push(line);
  });

  flushMarkdown("markdown-end");
  flushChecklist("checklist-end");

  return (
    <>{blocks}</>
  );
}

function MarkdownPreview({
  markdown,
  onToggleChecklist,
}: {
  markdown: string;
  onToggleChecklist?: (item: ChecklistItem) => void;
}) {
  const [collapsedSections, setCollapsedSections] = useState<string[]>([]);
  const rootSection = parseMarkdownSections(markdown);

  function toggleSection(id: string) {
    setCollapsedSections((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }

  function renderSection(section: MarkdownSection) {
    const isCollapsed = collapsedSections.includes(section.id);
    const headingButton = (
      <button
        type="button"
        onClick={() => toggleSection(section.id)}
        aria-expanded={!isCollapsed}
      >
        <span>{section.title}</span>
        <span
          className={
            isCollapsed
              ? "roadmapHeadingArrow visible"
              : "roadmapHeadingArrow"
          }
          aria-hidden="true"
        >
          {isCollapsed ? "›" : "⌄"}
        </span>
      </button>
    );

    return (
      <section className="roadmapMarkdownSection" key={section.id}>
        {section.level === 1 && (
          <h1 className="roadmapCollapsibleHeading">{headingButton}</h1>
        )}
        {section.level === 2 && (
          <h2 className="roadmapCollapsibleHeading">{headingButton}</h2>
        )}
        {section.level === 3 && (
          <h3 className="roadmapCollapsibleHeading">{headingButton}</h3>
        )}
        {section.level === 4 && (
          <h4 className="roadmapCollapsibleHeading">{headingButton}</h4>
        )}
        {section.level === 5 && (
          <h5 className="roadmapCollapsibleHeading">{headingButton}</h5>
        )}
        {section.level >= 6 && (
          <h6 className="roadmapCollapsibleHeading">{headingButton}</h6>
        )}
        {!isCollapsed && (
          <div className="roadmapSectionBody">
            <MarkdownBlock
              markdown={section.contentLines.join("\n")}
              onToggleChecklist={onToggleChecklist}
              startLine={section.lineNumber + 1}
            />
            {section.children.map((child) => renderSection(child))}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="roadmapMarkdown">
      <MarkdownBlock
        markdown={rootSection.contentLines.join("\n")}
        onToggleChecklist={onToggleChecklist}
        startLine={1}
      />
      {rootSection.children.map((section) => renderSection(section))}
    </div>
  );
}

type MarkdownMemoPageProps = {
  apiPath: string;
  ariaLabel: string;
  defaultMarkdown: string;
  defaultTitle: string;
  idPrefix: string;
  initialValue: unknown;
  pageTitle: string;
  storageKey: string;
  birthday?: string;
};

export function MarkdownMemoPage({
  apiPath,
  ariaLabel,
  defaultMarkdown,
  defaultTitle,
  idPrefix,
  initialValue,
  pageTitle,
  storageKey,
  birthday = "",
}: MarkdownMemoPageProps) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [roadmapBlocks, setRoadmapBlocks] = useState<RoadmapBlock[]>(() =>
    normalizeAnnualRoadmapBlocks(
      normalizeRoadmapBlocks(initialValue, defaultMarkdown, defaultTitle, idPrefix),
      currentYear,
      defaultMarkdown,
      idPrefix,
    ),
  );
  const [saver] = useState(() => createAppStateSaver(apiPath, Array.isArray(initialValue) && initialValue.length ? roadmapBlocks : []));
  const isSavingRef = useRef(false);
  const pendingSaveRef = useRef<string | null>(null);
  const roadmapBlocksRef = useRef(roadmapBlocks);
  roadmapBlocksRef.current = roadmapBlocks;

  useEffect(() => {
    if (initialValue !== null) return;

    async function loadMemos() {
      try {
        const response = await fetch(apiPath, { cache: "no-store" });
        const data = (await response.json()) as { value: unknown };
        const dbBlocks = normalizeAnnualRoadmapBlocks(normalizeRoadmapBlocks(data.value, defaultMarkdown, defaultTitle, idPrefix), currentYear, defaultMarkdown, idPrefix);
        const hasDbBlocks = Array.isArray(data.value) && data.value.length > 0;

        if (hasDbBlocks) {
          saver.reset(dbBlocks);
          setRoadmapBlocks(dbBlocks);
          return;
        }

        const stored = window.localStorage.getItem(storageKey);
        if (!stored) {
          setRoadmapBlocks(dbBlocks);
          return;
        }
        const migratedBlocks = normalizeAnnualRoadmapBlocks(normalizeRoadmapBlocks(stored, defaultMarkdown, defaultTitle, idPrefix), currentYear, defaultMarkdown, idPrefix);
        setRoadmapBlocks(migratedBlocks);
        if (await saver.save(migratedBlocks)) window.localStorage.removeItem(storageKey);
      } catch {
        const stored = window.localStorage.getItem(storageKey);
        setRoadmapBlocks(
          normalizeAnnualRoadmapBlocks(normalizeRoadmapBlocks(stored, defaultMarkdown, defaultTitle, idPrefix), currentYear, defaultMarkdown, idPrefix),
        );
      }
    }

    void loadMemos();
  }, [apiPath, currentYear, defaultMarkdown, defaultTitle, idPrefix, initialValue, storageKey]);

  function enqueueRoadmapSave(value: string) {
    if (pendingSaveRef.current === value) return;
    pendingSaveRef.current = value;
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    void (async () => {
      while (pendingSaveRef.current) {
        const nextValue = pendingSaveRef.current;
        pendingSaveRef.current = null;
        await saver.save(JSON.parse(nextValue));
      }
      isSavingRef.current = false;
    })();
  }

  function applyRoadmapBlocks(updater: (current: RoadmapBlock[]) => RoadmapBlock[]) {
    const nextBlocks = updater(roadmapBlocksRef.current);
    roadmapBlocksRef.current = nextBlocks;
    setRoadmapBlocks(nextBlocks);
    enqueueRoadmapSave(JSON.stringify(nextBlocks));
  }

  useEffect(() => () => {
    const value = JSON.stringify(roadmapBlocksRef.current);
    enqueueRoadmapSave(value);
  }, [apiPath]);

  function updateRoadmapMarkdown(
    blockId: string,
    updater: string | ((current: string) => string),
  ) {
    applyRoadmapBlocks((current) =>
      current.map((block) =>
        block.id === blockId
          ? {
              ...block,
              markdown:
                typeof updater === "function"
                  ? updater(block.markdown)
                  : updater,
            }
          : block,
      ),
    );
  }

  function updateRoadmapTitle(blockId: string, displayTitle: string) {
    applyRoadmapBlocks((current) => current.map((block) => {
      if (block.id !== blockId) return block;
      const year = block.year || selectedYear;
      return { ...block, year, displayTitle, title: getAnnualRoadmapStorageTitle(year, displayTitle) };
    }));
  }

  function updateRoadmapViewMode(blockId: string, viewMode: RoadmapViewMode) {
    applyRoadmapBlocks((current) =>
      current.map((block) =>
        block.id === blockId ? { ...block, viewMode } : block,
      ),
    );
  }

  function changeYear(direction: -1 | 1) {
    const nextYear = selectedYear + direction;
    setSelectedYear(nextYear);
    applyRoadmapBlocks((current) => {
      if (current.some((block) => block.year === nextYear)) return current;
      return [...current, createAnnualRoadmapBlock(nextYear, defaultMarkdown, idPrefix)];
    });
  }

  const activeRoadmap = roadmapBlocks.find((block) => block.year === selectedYear) || createAnnualRoadmapBlock(selectedYear, defaultMarkdown, idPrefix);
  const age = (() => {
    const [birthYear, birthMonth, birthDay] = birthday.split("-").map(Number);
    if (!birthYear || !birthMonth || !birthDay) return null;
    return selectedYear - birthYear;
  })();

  function resizeMemoTextarea(
    textarea: HTMLTextAreaElement | null,
    preserveScroll = false,
  ) {
    if (!textarea) return;
    const scrollY = window.scrollY;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
    if (preserveScroll) {
      requestAnimationFrame(() => {
        window.scrollTo({ top: scrollY });
      });
    }
  }

  useEffect(() => {
    document
      .querySelectorAll<HTMLTextAreaElement>(".roadmapEditorPane textarea")
      .forEach((textarea) => resizeMemoTextarea(textarea));
  }, [roadmapBlocks]);

  function toggleChecklist(blockId: string, item: ChecklistItem) {
    if (item.lineNumber < 1) return;
    const lineNumbers = new Set<number>();
    function collectLineNumbers(target: ChecklistItem) {
      lineNumbers.add(target.lineNumber);
      target.children.forEach(collectLineNumbers);
    }
    collectLineNumbers(item);
    const nextChecked = !item.checked;

    updateRoadmapMarkdown(blockId, (current) =>
      current
        .split("\n")
        .map((line, index) => {
          if (!lineNumbers.has(index + 1)) return line;
          if (!/^\s*[-*+]\s+\[( |x|X)\]\s+/.test(line)) return line;
          return line.replace(
            /^(\s*[-*+]\s+\[)( |x|X)(\]\s+)/,
            (_match, start: string, _marker: string, end: string) =>
              `${start}${nextChecked ? "x" : " "}${end}`,
          );
        })
        .join("\n"),
    );
  }

  function handleMarkdownKeyDown(
    event: KeyboardEvent<HTMLTextAreaElement>,
    blockId: string,
    markdown: string,
  ) {
    if (event.nativeEvent.isComposing) return;

    const textarea = event.currentTarget;
    const cursorStart = textarea.selectionStart;
    const cursorEnd = textarea.selectionEnd;
    const lineStart = markdown.lastIndexOf("\n", cursorStart - 1) + 1;
    const lineEndIndex = markdown.indexOf("\n", cursorStart);
    const lineEnd = lineEndIndex === -1 ? markdown.length : lineEndIndex;
    const currentLine = markdown.slice(lineStart, cursorStart);

    if (event.key === "Tab") {
      event.preventDefault();
      const selectionStartLine = markdown.lastIndexOf("\n", cursorStart - 1) + 1;
      const selectionEndLineEndIndex = markdown.indexOf("\n", cursorEnd);
      const selectionEndLineEnd =
        selectionEndLineEndIndex === -1 ? markdown.length : selectionEndLineEndIndex;
      const selectedBlock = markdown.slice(selectionStartLine, selectionEndLineEnd);
      const lines = selectedBlock.split("\n");
      const shouldHandleBlock = cursorStart !== cursorEnd || lines.length > 1;

      if (shouldHandleBlock) {
        const updatedLines = lines.map((line) =>
          event.shiftKey ? line.replace(/^ {1,4}/, "") : `    ${line}`,
        );
        const nextBlock = updatedLines.join("\n");
        let nextMarkdown =
          markdown.slice(0, selectionStartLine) +
          nextBlock +
          markdown.slice(selectionEndLineEnd);
        nextMarkdown = normalizeOrderedListAt(nextMarkdown, selectionStartLine);
        const cursorDelta = nextBlock.length - selectedBlock.length;
        updateRoadmapMarkdown(blockId, nextMarkdown);
        requestAnimationFrame(() => {
          textarea.setSelectionRange(
            Math.max(selectionStartLine, cursorStart + (event.shiftKey ? 0 : 4)),
            Math.max(selectionStartLine, cursorEnd + cursorDelta),
          );
        });
        return;
      }

      if (event.shiftKey) {
        const line = markdown.slice(lineStart, lineEnd);
        const nextLine = line.replace(/^ {1,4}/, "");
        const removed = line.length - nextLine.length;
        if (removed === 0) return;
        let nextMarkdown =
          markdown.slice(0, lineStart) + nextLine + markdown.slice(lineEnd);
        nextMarkdown = normalizeOrderedListAt(nextMarkdown, lineStart);
        const nextCursor = Math.max(lineStart, cursorStart - removed);
        updateRoadmapMarkdown(blockId, nextMarkdown);
        requestAnimationFrame(() => {
          textarea.setSelectionRange(nextCursor, nextCursor);
        });
        return;
      }

      const insertion = "    ";
      let nextMarkdown =
        markdown.slice(0, lineStart) +
        insertion +
        markdown.slice(lineStart);
      const nextCursor = cursorStart + insertion.length;
      nextMarkdown = normalizeOrderedListAt(nextMarkdown, nextCursor);
      updateRoadmapMarkdown(blockId, nextMarkdown);
      requestAnimationFrame(() => {
        textarea.setSelectionRange(nextCursor, nextCursor);
      });
      return;
    }

    if (event.key !== "Enter") return;

    const emptyListMatch = currentLine.match(
      /^(\s*)([-*+]|\d+\.|[-*+]\s+\[(?: |x|X)\])\s*$/,
    );

    if (emptyListMatch) {
      event.preventDefault();
      const isEmptyOrderedListItem = /^\s*\d+\.\s*$/.test(currentLine);
      const removalEnd =
        isEmptyOrderedListItem && markdown[cursorEnd] === "\n"
          ? cursorEnd + 1
          : cursorEnd;
      let nextMarkdown =
        markdown.slice(0, lineStart) + markdown.slice(removalEnd);
      if (isEmptyOrderedListItem) {
        nextMarkdown = normalizeOrderedListAt(nextMarkdown, lineStart);
      }
      updateRoadmapMarkdown(blockId, nextMarkdown);
      requestAnimationFrame(() => {
        textarea.setSelectionRange(lineStart, lineStart);
      });
      return;
    }

    const checklistMatch = currentLine.match(/^(\s*)[-*+]\s+\[( |x|X)\]\s+.+$/);
    const unorderedMatch = currentLine.match(/^(\s*)([-*+])\s+.+$/);
    const orderedMatch = currentLine.match(/^(\s*)(\d+)\.\s+.+$/);
    let nextPrefix = "";

    if (checklistMatch) {
      nextPrefix = `${checklistMatch[1]}- [ ] `;
    } else if (orderedMatch) {
      nextPrefix = `${orderedMatch[1]}${Number(orderedMatch[2]) + 1}. `;
    } else if (unorderedMatch) {
      nextPrefix = `${unorderedMatch[1]}${unorderedMatch[2]} `;
    } else {
      return;
    }

    event.preventDefault();
    const insertion = `\n${nextPrefix}`;
    let nextMarkdown =
      markdown.slice(0, cursorStart) + insertion + markdown.slice(cursorEnd);
    const nextCursor = cursorStart + insertion.length;
    if (orderedMatch) {
      nextMarkdown = normalizeOrderedListAt(nextMarkdown, nextCursor);
    }
    updateRoadmapMarkdown(blockId, nextMarkdown);
    requestAnimationFrame(() => {
      textarea.setSelectionRange(nextCursor, nextCursor);
    });
  }

  return (
    <main className="shell roadmapPage">
      <section className="roadmapHeader" aria-label={ariaLabel}>
        <div>
          <h1>{pageTitle}</h1>
        </div>
      </section>

      <div className="annualRoadmapToolbar">
        <div className="annualRoadmapYearSwitcher" aria-label="年を切り替え">
          <button type="button" onClick={() => changeYear(-1)} aria-label="前年へ">&lt;</button>
          <strong>{selectedYear}年</strong>
          {age !== null && <span>{age}歳</span>}
          <button type="button" onClick={() => changeYear(1)} aria-label="翌年へ">&gt;</button>
        </div>
      </div>

      <div className="roadmapBlockList">
        <section className={activeRoadmap.viewMode === "split" ? "roadmapBlock" : "roadmapBlock single"}>
          <div className="memoBlockHeader">
            <input className="memoTitleInput" aria-label={`${selectedYear}年のロードマップタイトル`} placeholder="ロードマップのタイトル" value={getAnnualRoadmapDisplayTitle(activeRoadmap)} onChange={(event) => updateRoadmapTitle(activeRoadmap.id, event.target.value)} />
            <div className="roadmapModeTabs" role="tablist" aria-label="表示モード">
              {viewModes.map((mode) => (
                <button className={activeRoadmap.viewMode === mode.key ? "miniTab active" : "miniTab"} key={mode.key} type="button" role="tab" aria-selected={activeRoadmap.viewMode === mode.key} aria-label={mode.label} title={mode.label} onClick={() => updateRoadmapViewMode(activeRoadmap.id, mode.key)}>
                  <span aria-hidden="true">{mode.icon}</span>
                </button>
              ))}
            </div>
          </div>
          <div className={activeRoadmap.viewMode === "split" ? "roadmapWorkspace" : "roadmapWorkspace single"}>
            {activeRoadmap.viewMode !== "preview" && <div className="roadmapEditorPane"><textarea aria-label={`${selectedYear}年の${ariaLabel}本文`} ref={resizeMemoTextarea} value={activeRoadmap.markdown} onKeyDown={(event) => handleMarkdownKeyDown(event, activeRoadmap.id, activeRoadmap.markdown)} onChange={(event) => {
              resizeMemoTextarea(event.currentTarget, true);
              const normalized = normalizeOrderedListAfterDeletion(activeRoadmap.markdown, event.target.value, event.currentTarget.selectionStart);
              updateRoadmapMarkdown(activeRoadmap.id, normalized.markdown);
              requestAnimationFrame(() => event.currentTarget.setSelectionRange(normalized.cursorPosition, normalized.cursorPosition));
            }} /></div>}
            {activeRoadmap.viewMode !== "memo" && <article className="roadmapPreviewPane" aria-label="プレビュー"><MarkdownPreview markdown={activeRoadmap.markdown} onToggleChecklist={(item) => toggleChecklist(activeRoadmap.id, item)} /></article>}
          </div>
        </section>
      </div>
    </main>
  );
}

export { defaultMemoMarkdown, memoStorageKey };
export type { ChecklistItem };
export { MarkdownPreview };
