/**
 * Compact mxCell helpers for AI-generated draw.io diagrams.
 *
 * Adapted from DayuanJiang/next-ai-draw-io (Apache-2.0):
 * packages/mcp-server/src/xml-attributes.ts and compact-cells.ts.
 *
 * Models write shapes and edges in a short form:
 *
 *   <mxCell id="2" value="cur" style="rounded=1;" x="40" y="40" w="120" h="60"/>
 *   <mxCell id="5" style="endArrow=block;" source="2" target="3"/>
 *
 * which is expanded here into standard draw.io cells with component
 * geometry (vertex="1", parent="1", mxGeometry). Named styles written as
 * <mxStyle name="..." value="..."/> are inlined into the cells that use them.
 */

export interface TagAttribute {
  name: string;
  value: string;
  start: number;
  end: number;
}

/** The attributes of one tag as written: name="value" or name='value'. */
export function readAttributes(tag: string): TagAttribute[] {
  const attributes: TagAttribute[] = [];
  for (const m of tag.matchAll(
    /\s*([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,
  )) {
    attributes.push({
      name: m[1],
      value: m[2] ?? m[3],
      start: (m.index ?? 0) + (m[0].length - m[0].trimStart().length),
      end: (m.index ?? 0) + m[0].length,
    });
  }
  return attributes;
}

// A whole mxCell: self-closing, or with its children (cells never nest)
const CELL_BLOCK =
  /<mxCell\b((?:[^<>"']|"[^"]*"|'[^']*')*?)\s*(?:\/>|>([\s\S]*?)<\/mxCell>)/g;

// CELL_BLOCK after the opening tag of the <object> or <UserObject> around
// the cell, which holds the id of a cell with a link or custom data
const WRAPPED_CELL_BLOCK =
  /(?:<(?:UserObject|object)\b((?:[^<>"']|"[^"]*"|'[^']*')*?)\s*>\s*)?<mxCell\b((?:[^<>"']|"[^"]*"|'[^']*')*?)\s*(?:\/>|>([\s\S]*?)<\/mxCell>)/g;

// The cell's own geometry, as opposed to one inside its custom data
const OWN_GEOMETRY =
  /<mxGeometry\b(?:[^<>"']|"[^"]*"|'[^']*')*?\bas=(?:"geometry"|'geometry')/;

// What only a line's geometry holds: waypoints, or an end that is a point
const LINE_POINTS =
  /<Array\b[^<>]*\bas=(?:"points"|'points')|<mxPoint\b[^<>]*\bas=(?:"(?:source|target)Point"|'(?:source|target)Point')/;

// The four compact attributes and the names draw.io uses for them
const SIZE_ATTRS = new Map([
  ["x", "x"],
  ["y", "y"],
  ["w", "width"],
  ["h", "height"],
  ["width", "width"],
  ["height", "height"],
]);
const isSize = (name: string) => SIZE_ATTRS.has(name);

// Attributes a cell is written with, in draw.io's usual order
const FIRST = ["id", "value", "style"];
const LAST = ["vertex", "edge", "parent", "source", "target"];

const attr = (name: string, value: string) =>
  ` ${name}="${value.replace(/"/g, "&quot;")}"`;
const attributeText = (attrs: TagAttribute[]) =>
  attrs.map((a) => attr(a.name, a.value)).join("");

function kindOf(
  byName: Map<string, string>,
  body: string,
): "edge" | "vertex" | null {
  if (
    byName.get("edge") === "1" ||
    (byName.get("vertex") !== "1" &&
      (byName.has("source") ||
        byName.has("target") ||
        LINE_POINTS.test(body)))
  ) {
    return "edge";
  }
  return byName.get("vertex") === "1" ||
    [...byName.keys()].some(isSize) ||
    OWN_GEOMETRY.test(body)
    ? "vertex"
    : null;
}

export function rootAndLayersOf(xml: string): {
  root: string;
  rootEnd?: number;
  layers: string[];
} {
  const attrsOf = (text: string) =>
    new Map(readAttributes(text).map((a) => [a.name, a.value]));
  const cells = Array.from(xml.matchAll(WRAPPED_CELL_BLOCK), (match) => {
    const byName = attrsOf(match[2]);
    return {
      id: (match[1] === undefined ? byName : attrsOf(match[1])).get("id"),
      byName,
      body: match[3] ?? "",
      end: (match.index ?? 0) + match[0].length,
    };
  });
  const rootCell = cells.find(
    ({ byName, body }) =>
      !byName.has("parent") && kindOf(byName, body) === null,
  );
  const root = rootCell?.id ?? "0";
  const layers = cells.flatMap(({ id, byName }) =>
    id && byName.get("parent") === root ? [id] : [],
  );
  return { root, rootEnd: rootCell?.end, layers };
}

export function defaultLayerOf(xml: string): string {
  const { layers } = rootAndLayersOf(xml);
  return layers.includes("1") ? "1" : (layers[0] ?? "1");
}

const CELL_ATTRS = [
  "style",
  "parent",
  "source",
  "target",
  "vertex",
  "edge",
  "connectable",
  "x",
  "y",
  "w",
  "h",
  "width",
  "height",
];

function wrapperAttributesToCell(xml: string): string {
  return xml.replace(
    WRAPPED_CELL_BLOCK,
    (block, wrapperText: string | undefined, cellText: string) => {
      if (wrapperText === undefined) return block;
      const own = new Set(readAttributes(cellText).map((a) => a.name));
      const outer = readAttributes(wrapperText);
      const moved = outer.filter(
        (a) => CELL_ATTRS.includes(a.name) && !own.has(a.name),
      );
      if (moved.length === 0) return block;
      const tag = block.startsWith("<UserObject") ? "UserObject" : "object";
      const kept = outer.filter((a) => !moved.includes(a));
      const cell = block.slice(block.indexOf("<mxCell"));
      return `<${tag}${attributeText(kept)}>${cell.replace(
        "<mxCell",
        `<mxCell${attributeText(moved)}`,
      )}`;
    },
  );
}

/** Expand compact shapes and edges into standard draw.io cells. */
export function expandCompactCells(xml: string, layer = "1"): string {
  const cells = wrapperAttributesToCell(xml);
  return cells.replace(
    CELL_BLOCK,
    (block, attrText: string, body?: string) => {
      const attrs = readAttributes(attrText);
      const byName = new Map(attrs.map((a) => [a.name, a.value]));
      const size = attrs.filter((a) => isSize(a.name));
      const inner = body ?? "";
      const hasGeometry = OWN_GEOMETRY.test(inner);
      const kind = kindOf(byName, inner);
      if (!kind) return block;
      const isEdge = kind === "edge";
      const isVertex = kind === "vertex";
      const complete =
        size.length === 0 &&
        byName.has(isEdge ? "edge" : "vertex") &&
        byName.has("parent") &&
        hasGeometry;
      if (complete) return block;

      const consumed = !hasGeometry && isVertex;
      const rest = attrs.filter(
        (a) =>
          !FIRST.includes(a.name) &&
          !LAST.includes(a.name) &&
          !(consumed && isSize(a.name)) &&
          !(isEdge && isSize(a.name)),
      );
      const ordered: [string, string][] = [
        ...FIRST.flatMap((n): [string, string][] =>
          byName.has(n) ? [[n, byName.get(n) ?? ""]] : [],
        ),
        ...rest.map((a): [string, string] => [a.name, a.value]),
        [isEdge ? "edge" : "vertex", "1"],
        ["parent", byName.get("parent") ?? layer],
        ...["source", "target"].flatMap((n): [string, string][] =>
          byName.has(n) ? [[n, byName.get(n) ?? ""]] : [],
        ),
      ];
      const written = ordered.map(([n, v]) => attr(n, v)).join("");
      let geometry = "";
      if (!hasGeometry) {
        if (isEdge) {
          geometry = '<mxGeometry relative="1" as="geometry"/>';
        } else {
          const get = (short: string, long: string, fallback: string) =>
            (byName.get(short) ?? byName.get(long) ?? fallback).replace(
              /^(-?\d+(?:\.\d+)?);$/,
              "$1",
            );
          geometry = `<mxGeometry${attr("x", get("x", "x", "0"))}${attr(
            "y",
            get("y", "y", "0"),
          )}${attr("width", get("w", "width", "120"))}${attr(
            "height",
            get("h", "height", "60"),
          )} as="geometry"/>`;
        }
      }
      return `<mxCell${written}>${geometry}${inner}</mxCell>`;
    },
  );
}

const NAMED_STYLE = /<mxStyle\b((?:[^<>"']|"[^"]*"|'[^']*')*?)\s*\/>/g;

/**
 * Inline `<mxStyle name="..." value="..."/>` definitions into the style of
 * each cell that names them (like CSS classes), then drop the definitions.
 */
export function expandNamedStyles(xml: string): string {
  const styles = new Map<string, string>();
  let stripped = xml.replace(NAMED_STYLE, (_block, attrText: string) => {
    const attrs = new Map(
      readAttributes(attrText).map((a) => [a.name, a.value]),
    );
    const name = attrs.get("name")?.trim();
    const value = attrs.get("value")?.trim();
    if (name && value) styles.set(name, value);
    return "";
  });
  if (styles.size === 0) return stripped;

  stripped = stripped.replace(
    /(<mxCell\b[^>]*?\bstyle=)(?:"([^"]*)"|'([^']*)')/g,
    (_block, prefix: string, doubleQuoted?: string, singleQuoted?: string) => {
      const raw = doubleQuoted ?? singleQuoted ?? "";
      const tokens = raw
        .split(";")
        .map((token) => token.trim())
        .filter(Boolean);
      const expanded: string[] = [];
      for (const token of tokens) {
        const definition = styles.get(token);
        if (definition) {
          expanded.push(...definition.split(";").filter(Boolean));
        } else {
          expanded.push(token);
        }
      }
      const style = expanded.join(";");
      return `${prefix}"${style.replace(/"/g, "&quot;")}"`;
    },
  );
  return stripped;
}
