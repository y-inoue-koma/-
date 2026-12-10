const fs = require("fs");
const D = require("docx");
const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle,
  ShadingType, VerticalAlign, VerticalMergeType, AlignmentType, ImageRun, Header, Footer, PageNumber,
  TabStopType, UnderlineType, HeightRule, PageBreak } = D;

const TEACHER = process.argv[2] === "teacher";
const FONT = "ＭＳ Ｐゴシック";
const RED = "C00000";
const W = 9638;          // A4 text width (margins 20mm)
const BW = W - 320;       // usable width inside a box

// ---------- text helpers ----------
// markup: _{..} subscript, ^{..} superscript, **..** bold
function fmt(str, o = {}) {
  const runs = []; let i = 0, buf = "", bold = false;
  const flush = () => { if (buf) { runs.push(new TextRun({ text: buf, bold: bold || o.bold, ...base(o) })); buf = ""; } };
  while (i < str.length) {
    const c = str[i];
    if ((c === "_" || c === "^") && str[i + 1] === "{") {
      flush(); const j = str.indexOf("}", i);
      runs.push(new TextRun({ text: str.slice(i + 2, j), bold: bold || o.bold, ...base(o), [c === "_" ? "subScript" : "superScript"]: true }));
      i = j + 1; continue;
    }
    if (c === "*" && str[i + 1] === "*") { flush(); bold = !bold; i += 2; continue; }
    buf += c; i++;
  }
  flush(); return runs;
}
function base(o) {
  const r = {};
  if (o.color) r.color = o.color;
  if (o.u) r.underline = { type: UnderlineType.SINGLE };
  if (o.size) r.size = o.size;
  if (o.wavy) r.underline = { type: UnderlineType.WAVE };
  return r;
}
// blank: （　　　） underlined; teacher → answer in red
function B(ans, n = 4) {
  if (TEACHER) return [new TextRun({ text: "（", underline: { type: UnderlineType.SINGLE } }),
    ...fmt(ans, { color: RED, bold: true, u: true }),
    new TextRun({ text: "）", underline: { type: UnderlineType.SINGLE } })];
  return [new TextRun({ text: "（" + "　".repeat(n) + "）", underline: { type: UnderlineType.SINGLE } })];
}
const flat = (parts) => parts.flatMap(p => typeof p === "string" ? fmt(p) : p);
function P(parts, opt = {}) {
  if (typeof parts === "string") parts = [parts];
  return new Paragraph({ children: flat(parts), spacing: { before: opt.before ?? 0, after: opt.after ?? 40, line: opt.line ?? 300 },
    indent: opt.indent ? { left: opt.indent, hanging: opt.hanging || 0 } : undefined, alignment: opt.align,
    keepNext: opt.keepNext });
}
const gap = (n = 1) => Array.from({ length: n }, () => new Paragraph({ children: [], spacing: { after: 0, line: 300 } }));
const ans = (text) => TEACHER ? fmt(text, { color: RED }) : [];

// ---------- table helpers ----------
const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const NOB = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB };
const LINE = (sz = 6) => ({ style: BorderStyle.SINGLE, size: sz, color: "000000" });
const ALLB = (sz = 6) => ({ top: LINE(sz), bottom: LINE(sz), left: LINE(sz), right: LINE(sz) });

function box(children, opt = {}) {
  return new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [W],
    rows: [new TableRow({ children: [new TableCell({
      width: { size: W, type: WidthType.DXA }, borders: ALLB(14),
      margins: { top: 120, bottom: 120, left: 160, right: 160 }, children,
    })] })],
  });
}
// equation with stacked fractions; items: string | {n, d}
function eq(items, indent = 300) {
  const widths = items.map(it => {
    const len = (s) => [...s.replace(/[_^]\{|\}|\*\*/g, "")].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 230 : 130), 0);
    const L = typeof it === "string" ? len(it) : Math.max(len(it.nt || it.n), len(it.dt || it.d));
    return L + 200;
  });
  const total = widths.reduce((a, b) => a + b, 0);
  const cell = (children, w, extra = {}) => new TableCell({ width: { size: w, type: WidthType.DXA }, borders: { top: NB, bottom: NB, left: NB, right: NB },
    margins: { top: 10, bottom: 10, left: 60, right: 60 }, verticalAlign: VerticalAlign.CENTER, children, ...extra });
  const cp = (parts) => new Paragraph({ children: flat(Array.isArray(parts) ? parts : [parts]), alignment: AlignmentType.CENTER, spacing: { after: 0, line: 280 } });
  const r1 = [], r2 = [];
  items.forEach((it, k) => {
    if (typeof it === "string") {
      r1.push(cell([cp(it)], widths[k], { verticalMerge: VerticalMergeType.RESTART }));
      r2.push(cell([cp("")], widths[k], { verticalMerge: VerticalMergeType.CONTINUE }));
    } else {
      r1.push(new TableCell({ width: { size: widths[k], type: WidthType.DXA }, borders: { top: NB, left: NB, right: NB, bottom: LINE(8) },
        margins: { top: 10, bottom: 10, left: 60, right: 60 }, children: [cp(it.np || it.n)] }));
      r2.push(cell([cp(it.dp || it.d)], widths[k], { verticalAlign: VerticalAlign.TOP }));
    }
  });
  return new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: widths, borders: NOB, indent: { size: indent, type: WidthType.DXA },
    rows: [new TableRow({ children: r1 }), new TableRow({ children: r2 })] });
}
// data grid
function grid(rows, widths, opt = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  return new Table({
    width: { size: total, type: WidthType.DXA }, columnWidths: widths, indent: { size: opt.indent ?? 200, type: WidthType.DXA },
    rows: rows.map((r, ri) => new TableRow({ height: opt.h ? { value: opt.h, rule: HeightRule.ATLEAST } : undefined,
      children: r.map((c, ci) => new TableCell({
        width: { size: widths[ci], type: WidthType.DXA }, borders: ALLB(6), verticalAlign: VerticalAlign.CENTER,
        shading: (opt.head && ri === 0) || (opt.headCol && ci === 0) ? { type: ShadingType.CLEAR, fill: "EDEDED", color: "auto" } : undefined,
        margins: { top: 40, bottom: 40, left: 80, right: 80 },
        children: [new Paragraph({ children: flat(Array.isArray(c) ? c : [c]), alignment: ci === 0 && opt.leftFirst ? AlignmentType.LEFT : AlignmentType.CENTER, spacing: { after: 0, line: 280 } })],
      })) })),
  });
}
// answer frame (記述・計算欄)
function frame(h, teacherText, width = W - 400, indent = 200) {
  return new Table({ width: { size: width, type: WidthType.DXA }, columnWidths: [width], indent: { size: indent, type: WidthType.DXA },
    rows: [new TableRow({ height: { value: h, rule: HeightRule.EXACT }, children: [new TableCell({
      width: { size: width, type: WidthType.DXA }, borders: ALLB(10), margins: { top: 80, bottom: 80, left: 140, right: 140 },
      children: (TEACHER && teacherText ? teacherText : [""]).map(t => new Paragraph({ children: fmt(t, { color: RED }), spacing: { after: 0, line: 280 } })) })] })] });
}
// side-by-side (image | text), borderless
function side(leftChildren, rightChildren, lw) {
  const rw = BW - lw;
  const c = (ch, w) => new TableCell({ width: { size: w, type: WidthType.DXA }, borders: { top: NB, bottom: NB, left: NB, right: NB },
    verticalAlign: VerticalAlign.CENTER, margins: { left: 40, right: 40 }, children: ch });
  return new Table({ width: { size: BW, type: WidthType.DXA }, columnWidths: [lw, rw], borders: NOB,
    rows: [new TableRow({ children: [c(leftChildren, lw), c(rightChildren, rw)] })] });
}
function img(file, wpx) {
  const buf = fs.readFileSync(file);
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [new ImageRun({ type: "png", data: buf, transformation: { width: wpx, height: Math.round(wpx * h / w) } })] });
}
const sub = (t) => P([t], { before: 60, after: 40 });                       // ＜A …＞
const prob = (t) => P([t], { before: 200, after: 60, keepNext: true });       // ～問題演習～
const point = () => new TextRun({ text: " Point! ", bold: true, shading: { type: ShadingType.CLEAR, fill: "D9D9D9", color: "auto" } });
const sec = (t) => new Paragraph({ children: [new TextRun({ text: t, shading: { type: ShadingType.CLEAR, fill: "D9D9D9", color: "auto" } })], spacing: { after: 40 } });

// ======================= CONTENT =======================
const body = [];

// ---- p1 ----
body.push(sec("１節　化学反応の速さ"));
body.push(P("１．反応速度", { after: 60 }));
body.push(box([
  sub("＜A 反応速度の表し方＞"),
  P(["化学反応が進む速さを", ...B("反応速度", 6), "といい、単位時間あたりの物質の", ...B("濃度", 4), "の変化量で表す。"]),
  ...gap(),
  eq(["反応速度 v ＝", { n: "反応物の濃度の減少量", d: "反応時間" }, "または", { n: "生成物の濃度の増加量", d: "反応時間" }]),
  P(["単位：", ...B("mol/(L・s)", 6), "　※変化量はすべて正の値（絶対値）で考える。"], { before: 80 }),
  ...gap(),
  P("A → B の反応で、時刻 t_{1} から t_{2} の間の反応速度は"),
  eq(["v_{A} ＝ －", { n: "Δ[A]", d: "Δt" }, "＝ －", { n: "[A]_{2} － [A]_{1}", d: "t_{2} － t_{1}" }, "　　v_{B} ＝", { n: "Δ[B]", d: "Δt" }]),
  P(["※反応物 A の濃度は", ...B("減少", 3), "するので Δ[A] は", ...B("負", 2), "の値になる。"], { before: 80 }),
  P(["　→", ...B("－（マイナス）", 5), "の符号をつけて、反応速度を正の値にする。"]),
  ...gap(),
  sub("＜B 平均の反応速度と瞬間の反応速度＞"),
  side([img("fig1.png", 230)], [
    P(["① 2点を結ぶ直線の傾き"]),
    P(["　→ t_{1}～t_{2} 間の", ...B("平均", 3), "の反応速度"], { after: 120 }),
    P(["② 曲線上の1点で引いた", ...B("接線", 3), "の傾き"]),
    P(["　→ その時刻における", ...B("瞬間", 3), "の反応速度"], { after: 120 }),
    P(["反応が進むと反応物の濃度が", ...B("小さく", 3), "なるので、反応速度はしだいに", ...B("小さく", 3), "なる。"]),
  ], 3700),
  sub("＜C 各物質の反応速度の関係＞"),
  P(["2A → B ＋ C の反応では　v_{A} : v_{B} : v_{C} ＝", ...B("2", 2), ":", ...B("1", 2), ":", ...B("1", 2)]),
  P([point(), "　各物質の反応速度の比は、化学反応式の", ...B("係数", 4), "の比に等しい！"], { before: 60 }),
]));

// ---- 問題演習1 ----
body.push(prob("～問題演習１～"));
body.push(P("　過酸化水素の分解反応　2H_{2}O_{2} → 2H_{2}O ＋ O_{2}　について、0.80 mol/L の過酸化水素水 20 mL に少量の酸化マンガン(Ⅳ)を加え、一定温度で H_{2}O_{2} の濃度を測定したところ、次の結果を得た。ただし、水溶液の体積変化は無視できるものとする。", { after: 80 }));
body.push(grid([["反応時間 t〔s〕", "0", "30", "60", "90"], ["[H_{2}O_{2}]〔mol/L〕", "0.80", "0.56", "0.40", "0.28"]], [2600, 1300, 1300, 1300, 1300], { headCol: true }));
body.push(P("(1) 各区間における H_{2}O_{2} の平均の分解速度〔mol/(L・s)〕を有効数字2桁で求めよ。", { before: 120 }));
body.push(grid([["0～30 秒", "30～60 秒", "60～90 秒"],
  [ans("8.0×10^{-3}"), ans("5.3×10^{-3}"), ans("4.0×10^{-3}")]], [2400, 2400, 2400], { head: true, h: 560 }));
body.push(P("(2) 0～30 秒における O_{2} の平均の生成速度〔mol/(L・s)〕を求めよ。（O_{2} も溶液中の濃度で考える）", { before: 120 }));
body.push(frame(700, ["v_{O2} ＝ ½ v_{H2O2} ＝ ½ × 8.0×10^{-3} ＝ 4.0×10^{-3} mol/(L・s)"]));
body.push(P("(3) 反応開始から 60 秒間に発生した O_{2} の物質量〔mol〕を求めよ。", { before: 120 }));
body.push(frame(1000, ["分解した H_{2}O_{2}：(0.80 － 0.40) × 20/1000 ＝ 8.0×10^{-3} mol", "O_{2} は H_{2}O_{2} の ½ 倍 → 4.0×10^{-3} mol"]));

// ---- 2. 反応速度式 ----
body.push(new Paragraph({ children: [new PageBreak()] }));
body.push(P("２．反応速度式", { after: 60 }));
body.push(box([
  sub("＜A 反応速度式＞"),
  P("H_{2} ＋ I_{2} → 2HI の反応速度 v は、[H_{2}] と [I_{2}] の積に比例することが実験からわかっている。"),
  P("v ＝ k[H_{2}][I_{2}]", { align: AlignmentType.CENTER, before: 60, after: 60 }),
  P(["反応速度と反応物の濃度の関係を表した式を", ...B("反応速度式", 6), "、"]),
  P(["比例定数 k を", ...B("反応速度定数", 6), "という。"]),
  P(["・k は反応の種類と", ...B("温度", 3), "によって決まり、反応物の", ...B("濃度", 3), "には関係しない。"], { before: 60 }),
  P(["　また、", ...B("触媒", 3), "を加えても k は変化する。"]),
  P(["・[I_{2}] を一定にして [H_{2}] を 2 倍 → v は", ...B("2", 2), "倍"], { before: 60 }),
  P(["・[H_{2}] と [I_{2}] をともに 2 倍 → v は", ...B("4", 2), "倍"]),
  ...gap(),
  sub("＜B 反応の次数＞"),
  P(["v ＝ k[A]^{x}[B]^{y} と表されるとき、x ＋ y を反応の", ...B("次数", 3), "という。"]),
  P(["例）v ＝ k[H_{2}][I_{2}] → ", ...B("2", 2), "次反応"]),
  ...gap(),
  P([point(), "　反応速度式は", ...B("実験", 3), "によって求めるもので、"], { before: 60 }),
  P(["　　　　　化学反応式の", ...B("係数", 3), "から決めることはできない！"]),
  P(["例）2H_{2}O_{2} → 2H_{2}O ＋ O_{2}　の反応速度式は　v ＝ k[H_{2}O_{2}]"], { before: 80 }),
  P(["　　→ 係数は 2 だが、[H_{2}O_{2}] の", ...B("1", 2), "乗に比例する（", ...B("1", 2), "次反応）。"]),
]));

body.push(prob("～問題演習２～"));
body.push(P("　A ＋ 2B → C の反応について、A と B の初濃度を変えて C の生成速度 v を測定し、次の結果を得た。この反応の反応速度式は v ＝ k[A]^{x}[B]^{y} で表される。", { after: 80 }));
body.push(grid([["", "[A]〔mol/L〕", "[B]〔mol/L〕", "v〔mol/(L・s)〕"],
  ["実験 1", "0.10", "0.10", "1.2×10^{-3}"], ["実験 2", "0.20", "0.10", "2.4×10^{-3}"], ["実験 3", "0.10", "0.20", "4.8×10^{-3}"]],
  [1400, 2200, 2200, 2600], { head: true }));
body.push(P("(1) x、y の値を求めよ。また、この反応は何次反応か。", { before: 120 }));
body.push(grid([["x", ans("1"), "y", ans("2"), "次数", ans("3 次")]], [700, 1500, 700, 1500, 900, 1500], { h: 560 }));
body.push(P("(2) 反応速度定数 k を単位とともに求めよ。", { before: 120 }));
body.push(frame(900, ["実験1より　k ＝ 1.2×10^{-3} ÷ (0.10 × 0.10^{2}) ＝ 1.2 L^{2}/(mol^{2}・s)"]));
body.push(P("(3) [A] ＝ 0.30 mol/L、[B] ＝ 0.30 mol/L のときの v を有効数字2桁で求めよ。", { before: 120 }));
body.push(frame(800, ["v ＝ 1.2 × 0.30 × 0.30^{2} ≒ 3.2×10^{-2} mol/(L・s)"]));

body.push(prob("～問題演習３～"));
body.push(P("　問題演習１の過酸化水素の分解反応の反応速度式は v ＝ k[H_{2}O_{2}] で表される。0～30 秒の区間について、[H_{2}O_{2}] の平均値を用いて k を求めよ。"));
body.push(frame(900, ["平均濃度 (0.80 ＋ 0.56)/2 ＝ 0.68 mol/L", "k ＝ 8.0×10^{-3} ÷ 0.68 ≒ 1.2×10^{-2} /s"]));

// ---- 3. 反応速度を変える条件 ----
body.push(new Paragraph({ children: [new PageBreak()] }));
body.push(P("３．反応速度を変える条件", { after: 60 }));
body.push(box([
  P(["化学反応は、反応物の粒子どうしが", ...B("衝突", 3), "することで起こる。"]),
  ...gap(),
  sub("＜A 濃度・圧力＞"),
  P(["濃度を大きくする → 単位時間あたりの", ...B("衝突回数", 5), "が増える → 反応速度が大きくなる。"]),
  P(["気体の反応では、", ...B("分圧", 3), "を大きくするほど反応速度が大きくなる。"]),
  ...gap(),
  sub("＜B 温度＞"),
  P(["温度を 10 K 上げると、反応速度は約", ...B("2～3", 3), "倍になることが多い。"]),
  side([img("fig2.png", 235)], [
    P(["反応が起こるには、", ...B("活性化エネルギー", 7), "（E_{a}）以上のエネルギーをもつ粒子どうしが衝突する必要がある。"], { after: 120 }),
    P("〔温度を上げると反応速度が大きくなる理由〕"),
    P(["① 熱運動が激しくなり、", ...B("衝突回数", 4), "が増える。"]),
    P(["② E_{a} 以上のエネルギーをもつ粒子の", ...B("割合", 3), "が増える。（図の色つき部分）"]),
    P("　→ ②の影響のほうがはるかに大きい！", { before: 40 }),
  ], 3800),
  sub("＜C 触媒＞"),
  P(["それ自身は反応の前後で変化しないが、反応速度を大きくする物質を", ...B("触媒", 3), "という。"]),
  P("例）過酸化水素水に加える酸化マンガン(Ⅳ) MnO_{2}、生体内ではたらく酵素"),
  side([img("fig3.png", 235)], [
    P(["触媒は、", ...B("活性化エネルギー", 7), "の小さい別の反応経路をつくる。"], { after: 120 }),
    P(["ア：", ...B("触媒なしの活性化エネルギー", 9)]),
    P(["イ：", ...B("触媒ありの活性化エネルギー", 9)]),
    P(["ウ：", ...B("反応エンタルピー", 7)]),
    P(["エ：", ...B("遷移状態（活性化状態）", 7)]),
    P(["※触媒を加えても、ウの大きさは", ...B("変化しない", 4), "。"], { before: 80 }),
  ], 3800),
  sub("＜D 表面積＞"),
  P(["固体が関わる反応では、固体を細かくすると", ...B("表面積", 3), "が大きくなり、反応速度が大きくなる。"]),
  P(["例）亜鉛と塩酸の反応は、塊状よりも", ...B("粉末", 3), "の亜鉛のほうが速く進む。"]),
]));

// ---- p4 problems ----
body.push(new Paragraph({ children: [new PageBreak()] }));
body.push(P("～問題演習４～", { after: 60 }));
const q4 = [
  "(1) 食品を冷蔵庫に保存すると、傷みにくくなる。",
  "(2) 線香は、空気中よりも酸素中のほうが激しく燃える。",
  "(3) 過酸化水素水に酸化マンガン(Ⅳ)を加えると、酸素が勢いよく発生する。",
  "(4) 鉄くぎは燃えにくいが、スチールウールは火をつけるとよく燃える。",
  "(5) だ液中のアミラーゼにより、デンプンの分解が体温程度でも速く進む。",
];
const q4a = ["イ", "ア", "ウ", "エ", "ウ"];
const q4w = [6900, 1100, 1100];
body.push(new Table({ width: { size: q4w.reduce((a, b) => a + b), type: WidthType.DXA }, columnWidths: q4w, borders: NOB,
  rows: [
    new TableRow({ children: [new TableCell({ width: { size: q4w[0], type: WidthType.DXA }, rowSpan: 6, borders: { top: NB, bottom: NB, left: NB, right: NB },
      children: [P("次の(1)～(5)の現象に最も関係の深い条件を、下のア～エから一つずつ選べ。", { after: 80 }), ...q4.map(t => P(t, { after: 60 })),
        P("　　ア 濃度　　イ 温度　　ウ 触媒　　エ 表面積", { before: 120 })] }),
      new TableCell({ width: { size: q4w[1], type: WidthType.DXA }, borders: { top: NB, bottom: NB, left: NB, right: NB }, children: [P("")] }),
      new TableCell({ width: { size: q4w[2], type: WidthType.DXA }, borders: { top: NB, bottom: NB, left: NB, right: NB }, children: [P("")] })] }),
    ...q4a.map((a, i) => new TableRow({ height: { value: 520, rule: HeightRule.ATLEAST }, children: [
      new TableCell({ width: { size: q4w[1], type: WidthType.DXA }, borders: ALLB(6), verticalAlign: VerticalAlign.CENTER, children: [P(`(${i + 1})`, { align: AlignmentType.CENTER, after: 0 })] }),
      new TableCell({ width: { size: q4w[2], type: WidthType.DXA }, borders: ALLB(6), verticalAlign: VerticalAlign.CENTER, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: ans(a) })] })] })),
  ] }));

body.push(prob("～問題演習５～"));
body.push(P("　温度を 10 K 上げるごとに反応速度が 2 倍になる反応がある。"));
body.push(P("(1) 20 ℃ から 50 ℃ にすると、反応速度は何倍になるか。", { before: 60 }));
body.push(frame(700, ["30 K 上昇 → 2^{3} ＝ 8 倍"]));
body.push(P("(2) 60 ℃ から 40 ℃ にすると、反応速度は何倍になるか。", { before: 120 }));
body.push(frame(700, ["20 K 低下 → (½)^{2} ＝ ¼ 倍（0.25 倍）"]));

body.push(prob("～記述の練習～"));
body.push(P("温度を上げると反応速度が大きくなる理由を、「活性化エネルギー」という語を用いて説明せよ。"));
body.push(frame(1500, ["温度を上げると粒子の熱運動が激しくなり、活性化エネルギー以上のエネルギーをもつ粒子の割合が増加するため、反応が起こる衝突の回数が増えるから。"]));

body.push(prob("～記述の練習～"));
body.push(P("反応速度式を化学反応式の係数から決めることができない理由を説明せよ。"));
body.push(frame(1300, ["多くの反応は、化学反応式のとおりに一度で進むのではなく、いくつかの段階（素反応）を経て進むため。反応速度式は実験によって決める必要がある。"]));

// ======================= DOCUMENT =======================
const header = new Header({ children: [new Paragraph({
  tabStops: [{ type: TabStopType.RIGHT, position: W }],
  children: [new TextRun("化学反応の速さ"), new TextRun("\t2026 年度高２化学" + (TEACHER ? "　【解答】" : ""))] })] });
const footer = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT] })] })] });

const doc = new Document({
  styles: { default: { document: { run: { font: { ascii: FONT, hAnsi: FONT, eastAsia: FONT }, size: 21 } } } },
  sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1000, left: 1134, right: 1134, header: 600, footer: 500 } } },
    headers: { default: header }, footers: { default: footer }, children: body }],
});
const out = TEACHER ? "反応速度_解答.docx" : "反応速度.docx";
Packer.toBuffer(doc).then(b => { fs.writeFileSync(out, b); console.log("wrote", out); });
