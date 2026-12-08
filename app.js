const COL = {
  ctl: "#FFAB19",
  var: "#FF8C1A",
  look: "#9966FF",
  op: "#59C059",
  fn: "#FF6680",
  ev: "#FFBF00",
  sense: "#5CB1D6",
  gray: "#8a8f98",
};
const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const pill = (t, c) => `<span class="rep" style="--c:${c}">${esc(t)}</span>`;

// These scanners ignore delimiters and separators inside strings or nested expressions.
function scan(s, cb) {
  let d = 0,
    q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") {
      q = c;
      continue;
    }
    if ("([{".includes(c)) {
      d++;
      continue;
    }
    if (")]}".includes(c)) {
      d--;
      continue;
    }
    if (d === 0) {
      const r = cb(i, c);
      if (r) i += r - 1;
    }
  }
}
function matchEnd(s, o) {
  let d = 0,
    q = null;
  for (let i = o; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === "\\") i++;
      else if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") q = c;
    else if ("([{".includes(c)) d++;
    else if (")]}".includes(c)) {
      d--;
      if (d === 0) return i;
    }
  }
  return -1;
}
function bdepth(s) {
  let d = 0,
    q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === "\\") i++;
      else if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") q = c;
    else if ("([{".includes(c)) d++;
    else if (")]}".includes(c)) d--;
  }
  return d;
}
function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === "\\") i++;
      else if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") q = c;
    else if (c === "#") return s.slice(0, i);
  }
  return s;
}
function splitArgs(s) {
  if (!s.trim()) return [];
  const idx = [];
  scan(s, (i, c) => {
    if (c === ",") idx.push(i);
    return 0;
  });
  const out = [];
  let p = 0;
  for (const i of idx) {
    out.push(s.slice(p, i));
    p = i + 1;
  }
  out.push(s.slice(p));
  return out.map((x) => x.trim()).filter(Boolean);
}
function findOp(s, ops) {
  const so = [...ops].sort((a, b) => b.length - a.length);
  let f = null;
  scan(s, (i) => {
    for (const op of so) {
      if (s.startsWith(op, i)) {
        const l = s.slice(0, i).trim(),
          r = s.slice(i + op.length).trim();
        if (!l || !r) continue;
        if ((op === "+" || op === "-") && /[+\-*\/%<>=(,]$/.test(l)) return 0;
        f = { l, op, r };
        return op.length;
      }
    }
    return 0;
  });
  return f;
}
function findAssign(s) {
  let f = -1;
  scan(s, (i, c) => {
    if (f < 0 && c === "=") {
      if (s[i + 1] === "=") return 2;
      if (!"=!<>+-*/%".includes(s[i - 1] || " ")) f = i;
    }
    return 0;
  });
  return f;
}
function callParts(s) {
  const m = s.match(/^([A-Za-z_][\w.]*)\s*\(/);
  if (!m) return null;
  const o = m[0].length - 1;
  if (matchEnd(s, o) !== s.length - 1) return null;
  return { name: m[1], args: splitArgs(s.slice(o + 1, -1)) };
}

// Convert a Python-like expression into nested reporter and literal blocks.
const MATH = new Set([
  "len",
  "int",
  "str",
  "float",
  "abs",
  "round",
  "min",
  "max",
  "sum",
  "range",
  "sorted",
  "bool",
  "list",
]);
function expr(s) {
  s = s.trim();
  if (!s) return "";
  while (s[0] === "(" && matchEnd(s, 0) === s.length - 1)
    s = s.slice(1, -1).trim();
  let m;
  if ((m = findOp(s, [" or "]))) return bool(m);
  if ((m = findOp(s, [" and "]))) return bool(m);
  if (/^not\s+/.test(s))
    return `<span class="rep bool" style="--c:${COL.op}">not ${expr(s.slice(4))}</span>`;
  if (
    (m = findOp(s, [
      "==",
      "!=",
      "<=",
      ">=",
      "<",
      ">",
      " in ",
      " not in ",
      " is not ",
      " is ",
    ]))
  )
    return bool(m);
  if ((m = findOp(s, ["+", "-"]))) return arith(m);
  if ((m = findOp(s, ["**", "*", "//", "/", "%"]))) return arith(m);
  const c = callParts(s);
  if (c) {
    const col =
      c.name === "input" ? COL.sense : MATH.has(c.name) ? COL.op : COL.fn;
    return `<span class="rep" style="--c:${col}"><b>${esc(c.name)}</b>${c.args.map(expr).join("")}</span>`;
  }
  if (/^[fbrFBR]?(['"]).*\1$/s.test(s))
    return `<span class="lit str">${esc(s.replace(/^[fbrFBR]?['"]|['"]$/g, ""))}</span>`;
  if (
    /^-?[\d.]+(e-?\d+)?$/.test(s) ||
    /^(True|False|None|true|false|null)$/.test(s)
  )
    return `<span class="lit">${esc(s)}</span>`;
  if (/^[\[{]/.test(s))
    return `<span class="rep" style="--c:${COL.sense}">${esc(s)}</span>`;
  return pill(s, COL.var);
}
const bool = (m) =>
  `<span class="rep bool" style="--c:${COL.op}">${expr(m.l)}<b>${esc(m.op.trim())}</b>${expr(m.r)}</span>`;
const arith = (m) =>
  `<span class="rep" style="--c:${COL.op}">${expr(m.l)}<b>${esc(m.op)}</b>${expr(m.r)}</span>`;

// Render parsed statements as Scratch-style blocks with their source-line metadata.
const S = (c, h) => `<div class="block" style="--c:${c}">${h}</div>`;
const C = (c, head, kids, hat) =>
  `<div class="c" style="--c:${c}"><div class="head${hat ? " hat" : ""}">${head}</div><div class="inner">${kids}</div><div class="foot"></div></div>`;
const stack = (ns) => `<div class="stack">${ns.map(render).join("")}</div>`;

function render(n) {
  const t = n.text,
    k = () => stack(n.kids);
  let m;
  let block;
  if ((m = t.match(/^(?:async\s+)?def\s+(\w+)\s*\((.*)\)\s*(?:->.*)?:$/)))
    block = C(
      COL.fn,
      `define <b>${esc(m[1])}</b> ${splitArgs(m[2])
        .map((a) => pill(a, "#e0486a"))
        .join("")}`,
      k(),
      1,
    );
  else if ((m = t.match(/^class\s+(\w+).*:$/)))
    block = C(COL.fn, `class <b>${esc(m[1])}</b>`, k(), 1);
  else if ((m = t.match(/^if\s+(.*):$/)))
    block = C(COL.ctl, `if ${expr(m[1])} then`, k());
  else if ((m = t.match(/^elif\s+(.*):$/)))
    block = C(COL.ctl, `else if ${expr(m[1])} then`, k());
  else if (/^else\s*:$/.test(t)) block = C(COL.ctl, "else", k());
  else if ((m = t.match(/^for\s+(\w+)\s+in\s+range\((.*)\)\s*:$/))) {
    const a = splitArgs(m[2]);
    const h =
      a.length === 1
        ? `repeat ${expr(a[0])} times · counter ${pill(m[1], COL.var)}`
        : `for ${pill(m[1], COL.var)} from ${expr(a[0])} to ${expr(a[1] || "")}${a[2] ? " step " + expr(a[2]) : ""}`;
    block = C(COL.ctl, h, k());
  } else if ((m = t.match(/^for\s+(.+?)\s+in\s+(.*):$/)))
    block = C(COL.ctl, `for each ${pill(m[1], COL.var)} in ${expr(m[2])}`, k());
  else if ((m = t.match(/^while\s+(.*):$/)))
    block = C(COL.ctl, `repeat while ${expr(m[1])}`, k());
  else if ((m = t.match(/^with\s+(.*):$/)))
    block = C(COL.ctl, `with ${expr(m[1])}`, k());
  else if ((m = t.match(/^except\b\s*(.*):$/)))
    block = C(COL.ctl, `on error ${esc(m[1])}`, k());
  else if (/^(try|finally)\s*:$/.test(t))
    block = C(COL.ctl, t.slice(0, -1) === "try" ? "try" : "finally", k());
  else if ((m = t.match(/^return\b\s*(.*)$/)))
    block = S(COL.fn, `return ${expr(m[1])}`);
  else if (/^(break|continue|pass)$/.test(t))
    block = S(
      COL.ctl,
      esc(
        t === "pass"
          ? "do nothing"
          : t === "break"
            ? "stop loop"
            : "next iteration",
      ),
    );
  else if (/^(import|from)\s/.test(t)) block = S(COL.ev, `${esc(t)}`);
  else if ((m = t.match(/^([\w.\[\]'"]+)\s*(\+|-|\*\*|\*|\/\/|\/|%)=\s*(.+)$/)))
    block =
      m[2] === "+"
        ? S(COL.var, `change ${pill(m[1], "#e07a00")} by ${expr(m[3])}`)
        : S(
            COL.var,
            `set ${pill(m[1], "#e07a00")} to ${expr(m[1] + " " + m[2] + " (" + m[3] + ")")}`,
          );
  else {
    const eq = findAssign(t);
    if (eq > 0)
      block = S(
        COL.var,
        `set ${pill(t.slice(0, eq).trim(), "#e07a00")} to ${expr(t.slice(eq + 1))}`,
      );
    else {
      const c = callParts(t);
      if (c)
        block =
          c.name === "print"
            ? S(COL.look, `say ${c.args.map(expr).join("") || "(nothing)"}`)
            : S(COL.fn, `<b>${esc(c.name)}</b> ${c.args.map(expr).join("")}`);
      else block = S(COL.gray, esc(t));
    }
  }
  return `<div class="mapped-block" data-source-lines="${n.lines.join(",")}">${block}</div>`;
}

// Join continued Python lines while retaining original line numbers, then nest by indentation.
function prep(src) {
  const out = [];
  let buf = "",
    ind = 0,
    sourceLines = [];
  src
    .replace(/\t/g, "    ")
    .split("\n")
    .forEach((raw, index) => {
      const line = stripComment(raw);
      if (!buf) {
        if (!line.trim()) return;
        ind = line.match(/^ */)[0].length;
      }
      buf += (buf ? " " : "") + line.trim();
      sourceLines.push(index);
      if (bdepth(buf) <= 0) {
        out.push({ indent: ind, text: buf, lines: sourceLines });
        buf = "";
        sourceLines = [];
      }
    });
  if (buf) out.push({ indent: ind, text: buf, lines: sourceLines });
  return out;
}
function parse(lines) {
  let p = 0;
  function block(ind) {
    const out = [];
    while (p < lines.length && lines[p].indent >= ind) {
      const L = lines[p++];
      const n = { text: L.text, kids: [], lines: L.lines };
      if (p < lines.length && lines[p].indent > L.indent)
        n.kids = block(lines[p].indent);
      out.push(n);
    }
    return out;
  }
  return block(lines.length ? lines[0].indent : 0);
}

// Normalize common JavaScript operators outside quoted strings for the shared expression renderer.
function mapJsOperators(text) {
  let out = "",
    chunk = "",
    quote = null,
    escaped = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      out += c;
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      out += chunk
        .replace(/!==/g, "!=")
        .replace(/===/g, "==")
        .replace(/&&/g, " and ")
        .replace(/\|\|/g, " or ")
        .replace(/!(?!=)/g, "not ");
      chunk = "";
      out += c;
      quote = c;
      continue;
    }
    chunk += c;
  }
  return (
    out +
    chunk
      .replace(/!==/g, "!=")
      .replace(/===/g, "==")
      .replace(/&&/g, " and ")
      .replace(/\|\|/g, " or ")
      .replace(/!(?!=)/g, "not ")
  );
}
// Translate supported JavaScript statements into the indentation-based tree used by Python.
function convertJSStatement(source, isBlock) {
  let text = mapJsOperators(source.trim())
    .replace(/;+\s*$/, "")
    .trim();
  let m;
  if (!text) return "";
  if ((m = text.match(/^(async\s+)?function\s+([$\w]+)\s*\((.*)\)$/)))
    return `${m[1] ? "async " : ""}def ${m[2]}(${m[3]}):`;
  if (
    (m = text.match(
      /^(?:const|let|var)\s+([$\w]+)\s*=\s*(?:\((.*?)\)|([$\w]+))\s*=>\s*(.*)$/,
    ))
  )
    return isBlock ? `def ${m[1]}(${m[2] ?? m[3]}):` : `${m[1]} = ${m[4]}`;
  if ((m = text.match(/^if\s*\((.*)\)$/))) return `if ${m[1]}:`;
  if ((m = text.match(/^else\s+if\s*\((.*)\)$/))) return `elif ${m[1]}:`;
  if ((m = text.match(/^else$/))) return "else:";
  if ((m = text.match(/^while\s*\((.*)\)$/))) return `while ${m[1]}:`;
  if (/^do$/.test(text)) return "while True:";
  if (
    (m = text.match(
      /^for\s*\(\s*(?:(?:let|const|var)\s+)?([$\w]+)\s*=\s*(.*?);\s*\1\s*(<|<=|>|>=)\s*(.*?);\s*\1\s*(\+\+|--|\+=\s*1|-=\s*1)\s*\)$/,
    ))
  ) {
    const start = m[2],
      limit = m[4],
      increment = m[5],
      inclusive = m[3] === "<=" || m[3] === ">=";
    const end = inclusive ? `(${limit}) + 1` : limit;
    return `for ${m[1]} in range(${start}, ${end}${increment === "--" || increment === "-= 1" ? ", -1" : ""}):`;
  }
  if (
    (m = text.match(
      /^for\s*\(\s*(?:(?:let|const|var)\s+)?([$\w]+)\s+(?:of|in)\s+(.*)\)$/,
    ))
  )
    return `for ${m[1]} in ${m[2]}:`;
  if ((m = text.match(/^try$/))) return "try:";
  if ((m = text.match(/^catch\s*(?:\((.*?)\))?$/)))
    return `except ${m[1] || ""}:`;
  if (/^finally$/.test(text)) return "finally:";
  if ((m = text.match(/^(?:const|let|var)\s+([$\w]+)\s*=\s*(.*)$/)))
    text = `${m[1]} = ${m[2]}`;
  if ((m = text.match(/^console\.log\s*\((.*)\)$/))) text = `print(${m[1]})`;
  text = text
    .replace(/([$\w.[\]]+)\s*\+\+$/, "$1 += 1")
    .replace(/([$\w.[\]]+)\s*--$/, "$1 -= 1");
  if (isBlock) return `with ${text}:`;
  return text;
}
// Split JavaScript at structural braces and semicolons without splitting strings or loop headers.
function parseJavaScript(source) {
  const events = [];
  let inComment = false;
  source.split("\n").forEach((raw, lineNumber) => {
    let text = "",
      quote = null,
      escaped = false,
      parens = 0;
    const flush = (type) => {
      const value = text.trim();
      text = "";
      if (value) events.push({ type, text: value, lines: [lineNumber] });
    };
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i],
        next = raw[i + 1];
      if (inComment) {
        if (c === "*" && next === "/") {
          inComment = false;
          i++;
        }
        continue;
      }
      if (quote) {
        text += c;
        if (escaped) escaped = false;
        else if (c === "\\") escaped = true;
        else if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        quote = c;
        text += c;
        continue;
      }
      if (c === "/" && next === "/") break;
      if (c === "/" && next === "*") {
        inComment = true;
        i++;
        continue;
      }
      if (c === "(" || c === "[") parens++;
      else if (c === ")" || c === "]") parens = Math.max(0, parens - 1);
      if (parens === 0 && c === "{") {
        flush("open");
        continue;
      }
      if (parens === 0 && c === "}") {
        flush("statement");
        events.push({ type: "close", lines: [lineNumber] });
        continue;
      }
      if (parens === 0 && c === ";") {
        flush("statement");
        continue;
      }
      text += c;
    }
    flush("statement");
  });
  const lines = [],
    openEntries = [];
  let indent = 0;
  for (const event of events) {
    if (event.type === "close") {
      indent = Math.max(0, indent - 1);
      const open = openEntries.pop();
      if (open)
        for (const line of event.lines)
          if (!open.lines.includes(line)) open.lines.push(line);
      continue;
    }
    const statement = convertJSStatement(event.text, event.type === "open");
    if (statement) {
      const entry = { indent: indent * 4, text: statement, lines: event.lines };
      lines.push(entry);
      if (event.type === "open") openEntries.push(entry);
    }
    if (event.type === "open") indent++;
  }
  return parse(lines);
}

// HTML void elements have no matching closing tag and should not be pushed onto the parse stack.
const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);
function htmlLineNumbers(source, start, end) {
  const lines = [];
  let current = 0;
  for (let i = 0; i < start; i++) if (source[i] === "\n") current++;
  lines.push(current);
  for (let i = start; i < end; i++)
    if (source[i] === "\n") lines.push(++current);
  return [...new Set(lines)];
}
// Build a nested element/text tree and attach source lines to both opening and closing tags.
function parseHTML(source) {
  const root = { kind: "root", children: [], lines: [] },
    stack = [root];
  const tokens = /<\/?[^>]+>|<!--[\s\S]*?-->|<![^>]*>|[^<]+/g;
  let match;
  while ((match = tokens.exec(source))) {
    const token = match[0],
      lines = htmlLineNumbers(source, match.index, tokens.lastIndex);
    if (token.startsWith("<!--")) continue;
    if (/^<!doctype\b/i.test(token)) {
      stack.at(-1).children.push({ kind: "text", text: token, lines });
      continue;
    }
    if (token.startsWith("</")) {
      const name = (token.match(/^<\/\s*([^\s>]+)/) || [])[1]?.toLowerCase();
      if (!name) continue;
      for (let i = stack.length - 1; i > 0; i--)
        if (stack[i].tag === name) {
          stack[i].lines = [...new Set([...stack[i].lines, ...lines])];
          stack.length = i;
          break;
        }
      continue;
    }
    if (token.startsWith("<")) {
      const tagMatch = token.match(/^<\s*([^\s/>]+)([\s\S]*?)\/?>$/);
      if (!tagMatch) continue;
      const tag = tagMatch[1].toLowerCase(),
        attrText = tagMatch[2];
      const attrs = [
        ...attrText.matchAll(
          /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,
        ),
      ].map((a) => [a[1], a[2] ?? a[3] ?? a[4] ?? ""]);
      const node = { kind: "element", tag, attrs, children: [], lines };
      stack.at(-1).children.push(node);
      if (!VOID_TAGS.has(tag) && !token.endsWith("/>")) stack.push(node);
      continue;
    }
    const value = token.trim();
    if (value) stack.at(-1).children.push({ kind: "text", text: value, lines });
  }
  return root.children;
}
function renderHTMLNode(node) {
  let block;
  if (node.kind === "text")
    block = S(COL.gray, `<span class="lit str">${esc(node.text)}</span>`);
  else {
    const attrs = node.attrs
      .map(([name, value]) =>
        pill(value ? `${name}="${value}"` : name, COL.var),
      )
      .join("");
    block = C(
      COL.look,
      `&lt;<b>${esc(node.tag)}</b>&gt; ${attrs}`,
      node.children.map(renderHTMLNode).join(""),
    );
  }
  return `<div class="mapped-block" data-source-lines="${node.lines.join(",")}">${block}</div>`;
}

// Keep language-specific parsers on the same renderer so block styles and hover links stay consistent.
function renderTree(tree) {
  if (!tree.length) return '<div class="err">Blocks will appear here.</div>';
  const defs = tree.filter((n) => /^(async\s+)?(def|class)\s/.test(n.text)),
    main = tree.filter((n) => !defs.includes(n));
  let html = defs.map((d) => `<div class="script">${render(d)}</div>`).join("");
  if (main.length)
    html =
      `<div class="script"><div class="block hat" style="--c:${COL.ev}">▶ when program starts</div>${stack(main)}</div>` +
      html;
  return html;
}
// Render HTML nodes directly while using the same source-line wrapper as code statements.
function renderHTML() {
  const tree = parseHTML(src.value);
  return tree.length
    ? `<div class="script">${tree.map(renderHTMLNode).join("")}</div>`
    : '<div class="err">Blocks will appear here.</div>';
}

function draw() {
  const ws = document.getElementById("ws");
  const src = document.getElementById("src").value;
  try {
    const language = document.getElementById("language").value;
    if (language === "javascript") {
      const jsTree = parseJavaScript(src);
      ws.innerHTML = renderTree(jsTree);
      buildLineMap();
      return;
    }
    if (language === "html") {
      ws.innerHTML = renderHTML();
      buildLineMap();
      return;
    }
    const tree = parse(prep(src));
    if (!tree.length) {
      ws.innerHTML = '<div class="err">Blocks will appear here.</div>';
      buildLineMap();
      return;
    }
    const defs = tree.filter((n) => /^(async\s+)?(def|class)\s/.test(n.text)),
      main = tree.filter((n) => !defs.includes(n));
    let h = defs.map((d) => `<div class="script">${render(d)}</div>`).join("");
    if (main.length)
      h =
        `<div class="script"><div class="block hat" style="--c:${COL.ev}">▶ when program starts</div>${stack(main)}</div>` +
        h;
    ws.innerHTML = h;
    buildLineMap();
  } catch (e) {
    ws.innerHTML = `<div class="err">Couldn’t read this code: ${esc(e.message)}</div>`;
    buildLineMap();
  }
}

// Starter programs are loaded explicitly or when the selected language changes.
const SAMPLE = `import random

def greet(name):
    print("Hello, " + name)

def is_even(n):
    return n % 2 == 0

score = 0
secret = random.randint(1, 10)

for i in range(5):
    guess = int(input("Guess: "))
    if guess == secret and not is_even(guess):
        score += 10
        print("Correct!")
        break
    elif guess > secret:
        print("Too high")
    else:
        print("Too low")

while score < 20:
    score = score + 5

greet("Scratcher")
`;
const SAMPLES = {
  python: SAMPLE,
  javascript: `function greet(name) {
  console.log("Hello, " + name);
}

let score = 0;
for (let i = 0; i < 5; i++) {
  if (i % 2 === 0) {
    score += 1;
  } else {
    console.log("odd");
  }
}

greet("Scratch");
`,
  html: `<!doctype html>
<html>
  <head>
    <title>My page</title>
  </head>
  <body>
    <h1 class="title">Hello!</h1>
    <p>Welcome to my page.</p>
    <img src="logo.png" alt="Logo">
  </body>
</html>
`,
};
const src = document.getElementById("src");
const ws = document.getElementById("ws");
const language = document.getElementById("language");
let blocksByLine = new Map();
let activeBlock = null;
let activeSourceLine = 0;
function buildLineMap() {
  // A line can map to multiple blocks when several HTML nodes share one source line.
  blocksByLine = new Map();
  ws.querySelectorAll(".mapped-block").forEach((block) =>
    block.dataset.sourceLines.split(",").forEach((line) => {
      const lineNumber = Number(line);
      if (!blocksByLine.has(lineNumber)) blocksByLine.set(lineNumber, []);
      blocksByLine.get(lineNumber).push(block);
    }),
  );
}
function lineAtPointer(event) {
  // Convert the pointer's vertical position into a textarea source-line index.
  const style = getComputedStyle(src);
  const lineHeight = parseFloat(style.lineHeight);
  const paddingTop = parseFloat(style.paddingTop);
  const y =
    event.clientY -
    src.getBoundingClientRect().top +
    src.scrollTop -
    paddingTop;
  return Math.max(0, Math.floor(y / lineHeight));
}
function relatedBlocks(line) {
  return blocksByLine.get(line) || [];
}
function setActive(blocks, line) {
  ws.querySelectorAll(".mapped-block.is-related").forEach((block) =>
    block.classList.remove("is-related"),
  );
  activeBlock = blocks[0] || null;
  blocks.forEach((block) => block.classList.add("is-related"));
  if (!activeBlock) {
    src.style.backgroundImage = "none";
    return;
  }
  activeSourceLine = line;
  const style = getComputedStyle(src);
  const height = parseFloat(style.lineHeight);
  const top = parseFloat(style.paddingTop) + line * height - src.scrollTop;
  src.style.backgroundImage = "linear-gradient(var(--hover), var(--hover))";
  src.style.backgroundSize = `100% ${height}px`;
  src.style.backgroundPosition = `0 ${top}px`;
  src.style.backgroundRepeat = "no-repeat";
}
// Scroll the workspace to the related block's header, even for tall nested blocks.
function scrollWorkspaceTo(block) {
  const target = block.querySelector(".head, .block");
  target?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
// Keep the matching source line and its editor panel in view.
function scrollSourceToLine(line) {
  const style = getComputedStyle(src);
  const lineHeight = parseFloat(style.lineHeight);
  const padding = parseFloat(style.paddingTop);
  const visibleHeight = src.clientHeight - padding * 2;
  const lineTop = line * lineHeight;

  if (lineTop < src.scrollTop) src.scrollTop = lineTop;
  else if (lineTop + lineHeight > src.scrollTop + visibleHeight)
    src.scrollTop = lineTop + lineHeight - visibleHeight;

  setActive(relatedBlocks(line), line);
  src.scrollIntoView({ block: "nearest", inline: "nearest" });
}
src.addEventListener("input", draw);
src.addEventListener("mousemove", (event) => {
  const line = lineAtPointer(event);
  setActive(relatedBlocks(line), line);
});
src.addEventListener("click", (event) => {
  const line = lineAtPointer(event);
  const blocks = relatedBlocks(line);
  if (!blocks.length) return;

  setActive(blocks, line);
  scrollWorkspaceTo(blocks[0]);
});
src.addEventListener("scroll", () => {
  if (activeBlock) setActive([activeBlock], activeSourceLine);
});
src.addEventListener("mouseleave", () => setActive([], 0));
ws.addEventListener("mouseover", (event) => {
  const block = event.target.closest(".mapped-block");
  if (!block) return;
  const lines = block.dataset.sourceLines.split(",").map(Number);
  setActive(relatedBlocks(lines[0]), lines[0]);
});
ws.addEventListener("mouseout", (event) => {
  const block = event.target.closest(".mapped-block");
  if (!block || block.contains(event.relatedTarget)) return;
  setActive([], 0);
});
ws.addEventListener("click", (event) => {
  const block = event.target.closest(".mapped-block");
  if (!block) return;

  const line = Number(block.dataset.sourceLines.split(",")[0]);
  scrollSourceToLine(line);
});
function updateLanguageUI() {
  const lang = language.value;
  const label =
    lang === "javascript" ? "JavaScript" : lang === "html" ? "HTML" : "Python";
  document.getElementById("language-label").textContent = `(${label})`;
  document.getElementById("file-label").firstChild.nodeValue =
    `Open .${lang === "javascript" ? "js" : lang === "html" ? "html" : "py"} file`;
  document.getElementById("sample").textContent = `Load ${label} sample`;
  document.getElementById("file").accept =
    `.${lang === "javascript" ? "js" : lang === "html" ? "html" : "py"},.txt,text/*`;
  src.placeholder = `Paste ${label} code here, or open a file…`;
}
language.addEventListener("change", () => {
  updateLanguageUI();
  src.value = SAMPLES[language.value];
  draw();
});
document.getElementById("sample").onclick = () => {
  src.value = SAMPLES[language.value];
  draw();
};
document.getElementById("file").onchange = (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    src.value = r.result;
    draw();
  };
  r.readAsText(f);
};
updateLanguageUI();
src.value = SAMPLE;
draw();
