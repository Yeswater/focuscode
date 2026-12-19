import type {
  AlgorithmVisual,
  ArrayState,
  LessonBeat,
  LessonScene,
  LessonSpec,
  IntervalState,
  LinkedState,
  SequenceState,
  VisualChip,
  VisualTone,
} from "./video-lesson";

export type BeatTiming = {
  start: number;
  end: number;
};

export type SceneTiming = {
  start: number;
  end: number;
  beats: BeatTiming[];
};

export type LessonTimeline = {
  duration: number;
  scenes: SceneTiming[];
};

type ToneColors = {
  main: string;
  soft: string;
  ink: string;
};

const tones: Record<VisualTone, ToneColors> = {
  mint: { main: "#79E1BC", soft: "#153F34", ink: "#B9F4E1" },
  blue: { main: "#7AB8FF", soft: "#17364F", ink: "#C6E1FF" },
  amber: { main: "#F5C36D", soft: "#49391F", ink: "#FFE2AD" },
  coral: { main: "#FF9584", soft: "#4B2B2B", ink: "#FFD1CA" },
  violet: { main: "#BDA8FF", soft: "#342B55", ink: "#E2D9FF" },
  muted: { main: "#89A79D", soft: "#1B4037", ink: "#C0D2CB" },
};

const fontDisplay = "'Heiti SC Medium', 'PingFang SC', sans-serif";
const fontBody = "'Heiti SC', 'PingFang SC', sans-serif";
const fontLight = "'Heiti SC Light', 'Heiti SC', sans-serif";
const fontMono = "'Menlo', 'SFMono-Regular', monospace";

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function lerp(from: number, to: number, progress: number) {
  return from + (to - from) * progress;
}

function easeOut(progress: number) {
  const value = clamp(progress);
  return 1 - (1 - value) ** 3;
}

function truncate(text: string, maxCharacters: number) {
  if (text.length <= maxCharacters) return text;
  return `${text.slice(0, Math.max(1, maxCharacters - 1))}…`;
}

function visualUnits(character: string) {
  return character.charCodeAt(0) > 255 ? 1 : 0.56;
}

function wrapText(text: string, maxUnits: number) {
  const lines: string[] = [];
  let line = "";
  let units = 0;
  for (const character of text) {
    const next = visualUnits(character);
    if (line && units + next > maxUnits) {
      lines.push(line);
      line = "";
      units = 0;
    }
    line += character;
    units += next;
  }
  if (line) lines.push(line);
  return lines;
}

function renderPlainLines(
  text: string,
  x: number,
  y: number,
  maxUnits: number,
  maxLines: number,
  lineHeight: number,
  attributes: string,
) {
  const wrapped = wrapText(text, maxUnits);
  const lines = wrapped.slice(0, maxLines);
  if (wrapped.length > maxLines) {
    const finalLine = lines.at(-1) ?? "";
    lines[lines.length - 1] =
      finalLine.length > 1 ? `${finalLine.slice(0, -1)}…` : finalLine;
  }
  return lines
    .map(
      (line, index) =>
        `<text x="${x}" y="${y + index * lineHeight}" ${attributes}>${escapeXml(line)}</text>`,
    )
    .join("");
}

function emphasisRanges(text: string, emphasis: string[] = []) {
  const ranges: Array<[number, number]> = [];
  const lowerText = text.toLowerCase();
  for (const phrase of emphasis) {
    if (!phrase) continue;
    const needle = phrase.toLowerCase();
    let cursor = 0;
    while (cursor < lowerText.length) {
      const index = lowerText.indexOf(needle, cursor);
      if (index < 0) break;
      ranges.push([index, index + phrase.length]);
      cursor = index + phrase.length;
    }
  }
  return ranges;
}

function renderCaptionLine(
  text: string,
  x: number,
  y: number,
  accented: (index: number) => boolean,
) {
  const spans: string[] = [];
  let currentAccent = accented(0);
  let current = "";
  for (let index = 0; index < text.length; index++) {
    const isAccent = accented(index);
    if (current && isAccent !== currentAccent) {
      spans.push(
        `<tspan fill="${currentAccent ? "#8FECCD" : "#F1FAF6"}" font-family="${
          currentAccent ? "Heiti SC Medium" : "Heiti SC"
        }">${escapeXml(current)}</tspan>`,
      );
      current = "";
    }
    currentAccent = isAccent;
    current += text[index];
  }
  if (current) {
    spans.push(
      `<tspan fill="${currentAccent ? "#8FECCD" : "#F1FAF6"}" font-family="${
        currentAccent ? "Heiti SC Medium" : "Heiti SC"
      }">${escapeXml(current)}</tspan>`,
    );
  }
  return `<text x="${x}" y="${y}" font-family="${fontBody}" font-size="33">${spans.join("")}</text>`;
}

function renderCaption(beat: LessonBeat, localBeatTime: number) {
  const lines = wrapText(beat.caption, 54).slice(0, 2);
  const ranges = emphasisRanges(beat.caption, beat.emphasis);
  const accented = (index: number) =>
    ranges.some(([start, end]) => index >= start && index < end);
  let offset = 0;
  const content = lines
    .map((line, index) => {
      const lineText = line;
      const lineOffset = offset;
      offset += lineText.length;
      const localAccent = (characterIndex: number) =>
        accented(lineOffset + characterIndex);
      return renderCaptionLine(
        lineText,
        146,
        914 + index * 44 + (1 - easeOut(localBeatTime / 0.35)) * 8,
        localAccent,
      );
    })
    .join("");
  const opacity = easeOut(localBeatTime / 0.28);
  return `<g opacity="${opacity}">
    <rect x="84" y="856" width="1752" height="136" rx="26" fill="#102F28" stroke="#285247" stroke-width="2"/>
    <circle cx="116" cy="890" r="8" fill="#79E1BC"/>
    <text x="116" y="895" font-family="${fontBody}" font-size="1" fill="transparent">旁白</text>
    ${content}
  </g>`;
}

function renderTop(
  lesson: LessonSpec,
  scene: LessonScene,
  sceneIndex: number,
  progress: number,
) {
  const segments = lesson.scenes
    .map((_, index) => {
      const x = 1490 + index * 59;
      const fill =
        index < sceneIndex ? "#79E1BC" : index === sceneIndex ? "#C8F7E6" : "#284F44";
      return `<rect x="${x}" y="51" width="47" height="6" rx="3" fill="${fill}"/>`;
    })
    .join("");
  return `
    <g>
      <rect x="82" y="30" width="42" height="42" rx="13" fill="#79E1BC"/>
      <path d="M94 51h18M103 42v18" stroke="#10372D" stroke-width="4" stroke-linecap="round"/>
      <text x="138" y="49" font-family="${fontDisplay}" font-size="24" fill="#F3FBF7">FocusCode</text>
      <text x="138" y="69" font-family="${fontLight}" font-size="14" fill="#83A69A" letter-spacing="1.4">ALGORITHM STUDIO · VISUAL LESSON</text>
      <text x="1510" y="88" font-family="${fontBody}" font-size="14" fill="#8DAFA3" text-anchor="end">${String(sceneIndex + 1).padStart(2, "0")} / ${String(lesson.scenes.length).padStart(2, "0")}</text>
      ${segments}
      <rect x="91" y="103" width="${Math.max(90, scene.phase.length * 24 + 50)}" height="34" rx="17" fill="#17463A" stroke="#2A5A4C"/>
      <text x="116" y="126" font-family="${fontBody}" font-size="16" fill="#8FECCD">${escapeXml(scene.phase)}</text>
      <text x="92" y="192" font-family="${fontDisplay}" font-size="57" fill="#F3FBF7">${escapeXml(truncate(scene.title, 24))}</text>
      <text x="94" y="224" font-family="${fontLight}" font-size="23" fill="#9BB8AE">${escapeXml(truncate(scene.subtitle, 45))}</text>
      <text x="1810" y="219" font-family="${fontBody}" font-size="15" fill="#86A99D" text-anchor="end">${Math.round(progress * 100)}% · 自适应节奏</text>
    </g>`;
}

function renderAside(aside: string, stateLine: string) {
  return `
    <rect x="1330" y="252" width="454" height="556" rx="28" fill="#123B31" stroke="#255448" stroke-width="2"/>
    <text x="1361" y="293" font-family="${fontBody}" font-size="15" fill="#82AA9C" letter-spacing="2">此刻发生什么</text>
    ${renderPlainLines(
      stateLine,
      1360,
      344,
      14.4,
      3,
      38,
      `font-family="${fontDisplay}" font-size="31" fill="#F1FAF6"`,
    )}
    <rect x="1360" y="653" width="394" height="1" fill="#2B594C"/>
    <text x="1361" y="690" font-family="${fontBody}" font-size="15" fill="#82AA9C" letter-spacing="2">讲解提示</text>
    ${renderPlainLines(
      aside,
      1360,
      729,
      17,
      2,
      31,
      `font-family="${fontLight}" font-size="21" fill="#B8CEC6"`,
    )}
    <circle cx="1378" cy="787" r="9" fill="#17463A" stroke="#79E1BC" stroke-width="3"/>
    <path d="m1374 787 3 3 6-8" fill="none" stroke="#9CEFD5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="1398" y="792" font-family="${fontBody}" font-size="15" fill="#88B2A3">一次只看一个变量</text>
  `;
}

function renderChip(chip: VisualChip, x: number, y: number, width: number) {
  const tone = tones[chip.tone ?? "muted"];
  return `
    <rect x="${x}" y="${y}" width="${width}" height="70" rx="17" fill="${tone.soft}" stroke="${tone.main}" stroke-opacity="0.34"/>
    <text x="${x + 18}" y="${y + 23}" font-family="${fontBody}" font-size="13" fill="${tone.main}" letter-spacing="1">${escapeXml(chip.label)}</text>
    <text x="${x + 18}" y="${y + 53}" font-family="${fontDisplay}" font-size="23" fill="${tone.ink}">${escapeXml(truncate(chip.value, 25))}</text>`;
}

function interpolateArrayState(
  previous: ArrayState,
  current: ArrayState,
  progress: number,
): ArrayState {
  let active = current.active;
  if (previous.active !== undefined && current.active !== undefined) {
    active = lerp(previous.active, current.active, progress);
  }
  const pointers = current.pointers?.map((pointer) => {
    const oldPointer = previous.pointers?.find(
      (candidate) => candidate.name === pointer.name,
    );
    return {
      ...pointer,
      index: oldPointer
        ? lerp(oldPointer.index, pointer.index, progress)
        : pointer.index,
    };
  });
  const ranges = current.ranges?.map((range, index) => {
    const oldRange = previous.ranges?.[index];
    return oldRange
      ? {
          ...range,
          start: lerp(oldRange.start, range.start, progress),
          end: lerp(oldRange.end, range.end, progress),
        }
      : range;
  });
  return { ...current, active, pointers, ranges };
}

function renderArrayVisual(
  visual: Extract<AlgorithmVisual, { kind: "array" }>,
  state: ArrayState,
) {
  const values = visual.values;
  const count = values.length;
  const stageX = 145;
  const stageWidth = 1135;
  const gap = count > 7 ? 14 : 18;
  const cellWidth = Math.min(116, (stageWidth - gap * (count - 1) - 25) / count);
  const totalWidth = cellWidth * count + gap * (count - 1);
  const startX = stageX + (stageWidth - totalWidth) / 2;
  const cellX = (index: number) => startX + index * (cellWidth + gap);

  if (visual.presentation === "bars") {
    const baseline = 604;
    const maxAbsolute = Math.max(...values.map((value) => Math.abs(Number(value))), 1);
    const scale = 125 / maxAbsolute;
    const rangeMarkup = (state.ranges ?? [])
      .map((range) => {
        const tone = tones[range.tone ?? "mint"];
        const x = cellX(range.start) - 8;
        const width = cellX(range.end) + cellWidth - cellX(range.start) + 16;
        return `<rect x="${x}" y="354" width="${width}" height="312" rx="22" fill="${tone.main}" fill-opacity="0.07" stroke="${tone.main}" stroke-opacity="0.3" stroke-dasharray="8 9"/>
          ${
            range.label
              ? `<text x="${x + 12}" y="340" font-family="${fontBody}" font-size="16" fill="${tone.main}">${escapeXml(range.label)}</text>`
              : ""
          }`;
      })
      .join("");
    const barMarkup = values
      .map((value, index) => {
        const numeric = Number(value);
        const height = Math.max(10, Math.abs(numeric) * scale);
        const y = numeric >= 0 ? baseline - height : baseline;
        const activeDistance =
          state.active === undefined ? 99 : Math.abs(index - state.active);
        const isActive = activeDistance < 0.55;
        const fill = isActive ? "#79E1BC" : numeric >= 0 ? "#2E7965" : "#7B4A48";
        const stroke = isActive ? "#B9F4E1" : numeric >= 0 ? "#4B9A83" : "#A9635D";
        return `<g>
          <rect x="${cellX(index)}" y="${y}" width="${cellWidth}" height="${height}" rx="13" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
          <text x="${cellX(index) + cellWidth / 2}" y="${numeric >= 0 ? y - 16 : y + height + 30}" font-family="${fontDisplay}" font-size="27" text-anchor="middle" fill="${isActive ? "#D5FBEF" : "#C7D9D2"}">${numeric}</text>
          <text x="${cellX(index) + cellWidth / 2}" y="${baseline + 54}" font-family="${fontMono}" font-size="14" text-anchor="middle" fill="#668C80">${index}</text>
        </g>`;
      })
      .join("");
    return `${rangeMarkup}
      <line x1="${stageX}" y1="${baseline}" x2="${stageX + stageWidth}" y2="${baseline}" stroke="#315F52" stroke-width="2"/>
      ${barMarkup}`;
  }

  const baseY = 470;
  const rangeMarkup = (state.ranges ?? [])
    .map((range) => {
      const tone = tones[range.tone ?? "mint"];
      const left = cellX(range.start) - 9;
      const right = cellX(range.end) + cellWidth + 9;
      return `<rect x="${left}" y="402" width="${right - left}" height="154" rx="22" fill="${tone.main}" fill-opacity="0.07" stroke="${tone.main}" stroke-opacity="0.42" stroke-width="2"/>
        ${
          range.label
            ? `<text x="${left + 11}" y="385" font-family="${fontBody}" font-size="16" fill="${tone.main}">${escapeXml(range.label)}</text>`
            : ""
        }`;
    })
    .join("");
  const cells = values
    .map((value, index) => {
      const activeDistance =
        state.active === undefined ? 99 : Math.abs(index - state.active);
      const active = activeDistance < 0.55;
      const opacity = state.active === undefined ? 1 : clamp(1 - activeDistance * 0.35, 0.52, 1);
      return `<g opacity="${opacity}">
        <rect x="${cellX(index)}" y="${baseY}" width="${cellWidth}" height="104" rx="19" fill="${active ? "#1B6552" : "#153D34"}" stroke="${active ? "#8FECCD" : "#2F6254"}" stroke-width="${active ? 3 : 2}"/>
        <text x="${cellX(index) + cellWidth / 2}" y="${baseY + 67}" font-family="${fontDisplay}" font-size="${String(value).length > 2 ? 30 : 38}" text-anchor="middle" fill="${active ? "#E7FFF7" : "#D5E7E0"}">${escapeXml(String(value))}</text>
        <text x="${cellX(index) + cellWidth / 2}" y="${baseY + 130}" font-family="${fontMono}" font-size="14" text-anchor="middle" fill="#668C80">${index}</text>
      </g>`;
    })
    .join("");
  const pointerMarkup = (state.pointers ?? [])
    .map((pointer, index) => {
      const tone = tones[pointer.tone ?? "mint"];
      const x = cellX(pointer.index) + cellWidth / 2;
      const y = baseY + 156 + (index % 2) * 42;
      return `<g>
        <path d="M ${x} ${y - 12} l -8 -12 h 16 z" fill="${tone.main}"/>
        <rect x="${x - 38}" y="${y - 10}" width="76" height="31" rx="15" fill="${tone.main}"/>
        <text x="${x}" y="${y + 11}" font-family="${fontMono}" font-size="15" font-weight="700" text-anchor="middle" fill="#0B2C23">${escapeXml(pointer.name)}</text>
      </g>`;
    })
    .join("");
  return `${rangeMarkup}${cells}${pointerMarkup}`;
}

function renderSequenceVisual(
  visual: Extract<AlgorithmVisual, { kind: "sequence" }>,
  state: SequenceState,
) {
  const itemWidth = visual.items.length <= 3 ? 150 : 120;
  const gap = 18;
  const total = visual.items.length * itemWidth + (visual.items.length - 1) * gap;
  const startX = 140 + (1120 - total) / 2;
  const active = state.active ?? -1;
  const items = visual.items
    .map((item, index) => {
      const x = startX + index * (itemWidth + gap);
      const isActive = index === active;
      const marked = state.marked?.includes(index) ?? false;
      const used = state.used?.includes(index) ?? false;
      const fill = isActive
        ? "#1C6754"
        : marked
          ? "#1C4B3E"
          : used
            ? "#3F3C58"
            : "#153D34";
      const stroke = isActive ? "#8FECCD" : marked ? "#5DB497" : "#306356";
      return `<g>
        <rect x="${x}" y="353" width="${itemWidth}" height="108" rx="21" fill="${fill}" stroke="${stroke}" stroke-width="${isActive ? 3 : 2}"/>
        <text x="${x + itemWidth / 2}" y="425" font-family="${fontMono}" font-size="42" text-anchor="middle" fill="${isActive ? "#E9FFF8" : "#D4E7DF"}">${escapeXml(item)}</text>
        ${
          marked
            ? `<circle cx="${x + itemWidth - 17}" cy="370" r="12" fill="#79E1BC"/><path d="m${x + itemWidth - 22} 370 4 4 7-8" stroke="#0E392E" stroke-width="3" fill="none"/>`
            : ""
        }
        ${
          used
            ? `<text x="${x + itemWidth / 2}" y="489" font-family="${fontBody}" font-size="14" fill="#BDA8FF" text-anchor="middle">used = true</text>`
            : ""
        }
      </g>`;
    })
    .join("");

  const stackMarkup = state.stack
    ? `<text x="170" y="552" font-family="${fontBody}" font-size="17" fill="#82AA9C">${escapeXml(visual.stackLabel ?? "栈")}</text>
       <line x1="170" y1="650" x2="${Math.max(530, 220 + state.stack.length * 92)}" y2="650" stroke="#386A5D" stroke-width="3"/>
       ${state.stack
         .map((item, index) => {
           const x = 220 + index * 92;
           return `<rect x="${x}" y="564" width="68" height="82" rx="15" fill="#1A5143" stroke="#72CDAF" stroke-width="2"/>
             <text x="${x + 34}" y="616" font-family="${fontMono}" font-size="34" text-anchor="middle" fill="#E1FFF5">${escapeXml(item)}</text>`;
         })
         .join("")}`
    : "";
  const pathMarkup = state.path
    ? `<text x="170" y="552" font-family="${fontBody}" font-size="17" fill="#82AA9C">${escapeXml(visual.pathLabel ?? "当前路径")}</text>
       ${state.path.length
         ? state.path
             .map((item, index) => {
               const x = 220 + index * 112;
               return `<rect x="${x}" y="569" width="82" height="80" rx="17" fill="#193D53" stroke="#7AB8FF" stroke-width="2"/>
                 <text x="${x + 41}" y="621" font-family="${fontMono}" font-size="34" text-anchor="middle" fill="#D9ECFF">${escapeXml(item)}</text>`;
             })
             .join("")
         : `<rect x="220" y="569" width="190" height="80" rx="17" fill="#123029" stroke="#2D554A" stroke-dasharray="8 8"/>
            <text x="315" y="617" font-family="${fontLight}" font-size="20" text-anchor="middle" fill="#668E82">等待选择</text>`}`
    : "";
  const output = state.output?.length
    ? `<text x="170" y="710" font-family="${fontBody}" font-size="16" fill="#82AA9C">答案</text>
       ${state.output
         .map(
           (item, index) =>
             `<rect x="${230 + index * 116}" y="683" width="96" height="42" rx="13" fill="#1B5142" stroke="#4FAE8F"/><text x="${278 + index * 116}" y="712" font-family="${fontMono}" font-size="22" text-anchor="middle" fill="#CFF8EA">${escapeXml(item)}</text>`,
         )
         .join("")}`
    : "";
  return `${items}${stackMarkup}${pathMarkup}${output}`;
}

function renderIntervalsVisual(
  visual: Extract<AlgorithmVisual, { kind: "intervals" }>,
  state: Extract<AlgorithmVisual, { kind: "intervals" }>["states"][number],
) {
  const scaleX = (value: number) => 205 + (value - 1) * 52;
  const rows = visual.intervals
    .map(([start, end], index) => {
      const y = 326 + index * 58;
      const active = index === state.active;
      return `<g opacity="${state.active === undefined || active || index < (state.active ?? 0) ? 1 : 0.45}">
        <text x="145" y="${y + 27}" font-family="${fontBody}" font-size="16" fill="${active ? "#8FECCD" : "#789B90"}">输入 ${index + 1}</text>
        <rect x="${scaleX(start)}" y="${y}" width="${scaleX(end) - scaleX(start) + 36}" height="38" rx="12" fill="${active ? "#2A8069" : "#1B5143"}" stroke="${active ? "#8FECCD" : "#3C7565"}" stroke-width="2"/>
        <text x="${scaleX(start) + 15}" y="${y + 27}" font-family="${fontMono}" font-size="17" fill="#DDF7EE">[${start}, ${end}]</text>
      </g>`;
    })
    .join("");
  return `${rows}
    <line x1="145" y1="575" x2="1245" y2="575" stroke="#2C594D" stroke-width="2"/>
    <text x="145" y="625" font-family="${fontBody}" font-size="17" fill="#8FECCD">合并结果</text>
    ${state.merged
      .map(([start, end], index) => {
        const x = scaleX(start);
        const width = Math.max(48, scaleX(end) - x + 36);
        return `<g>
          <rect x="${x}" y="650" width="${width}" height="48" rx="14" fill="#153F34" stroke="#65C5A5" stroke-width="2"/>
          <text x="${x + 15}" y="682" font-family="${fontMono}" font-size="18" fill="#CFF8EA">[${start}, ${end}]</text>
          <text x="${x + 8}" y="724" font-family="${fontMono}" font-size="12" fill="#638C7F">${index + 1}</text>
        </g>`;
      })
      .join("")}`;
}

function renderTreeVisual(
  visual: Extract<AlgorithmVisual, { kind: "tree" }>,
  state: Extract<AlgorithmVisual, { kind: "tree" }>["states"][number],
) {
  const positions = visual.levels.map((level, levelIndex) => {
    const count = level.length;
    return level.map((value, nodeIndex) => {
      const spacing = 225 / Math.max(1, Math.pow(2, levelIndex) * 0.72);
      const width = Math.min(1060, count * spacing);
      const start = 170 + (1060 - width) / 2;
      return {
        value,
        x: start + (nodeIndex + 0.5) * (width / count),
        y: 348 + levelIndex * 126,
      };
    });
  });
  const lines = positions.slice(1).flatMap((level, levelIndex) =>
    level.map((node, nodeIndex) => {
      const parent = positions[levelIndex][Math.floor(nodeIndex / 2)];
      if (!parent) return "";
      return `<line x1="${parent.x}" y1="${parent.y + 36}" x2="${node.x}" y2="${node.y - 36}" stroke="#326657" stroke-width="3"/>`;
    }),
  );
  const nodes = positions.flatMap((level, levelIndex) =>
    level.map((node) => {
      const active = state.activeLevel === levelIndex;
      const processed = state.processed?.includes(node.value) ?? false;
      return `<g>
        <circle cx="${node.x}" cy="${node.y}" r="39" fill="${active ? "#236B57" : processed ? "#174A3D" : "#14372F"}" stroke="${active ? "#8FECCD" : processed ? "#4B9B82" : "#2D5B4F"}" stroke-width="${active ? 3 : 2}"/>
        <text x="${node.x}" y="${node.y + 12}" font-family="${fontMono}" font-size="30" text-anchor="middle" fill="${active ? "#ECFFF9" : "#C8DDD5"}">${escapeXml(node.value)}</text>
      </g>`;
    }),
  );
  return `${lines.join("")}${nodes.join("")}
    <text x="160" y="704" font-family="${fontBody}" font-size="16" fill="#82AA9C">队列</text>
    ${
      state.queue?.length
        ? state.queue
            .map(
              (item, index) =>
                `<rect x="${224 + index * 76}" y="674" width="58" height="42" rx="13" fill="#173F50" stroke="#65A7DF"/><text x="${253 + index * 76}" y="703" font-family="${fontMono}" font-size="22" text-anchor="middle" fill="#D5E9FF">${escapeXml(item)}</text>`,
            )
            .join("")
        : `<text x="224" y="704" font-family="${fontLight}" font-size="19" fill="#648C80">队列为空</text>`
    }`;
}

function renderLinkedVisual(
  visual: Extract<AlgorithmVisual, { kind: "linked" }>,
  state: LinkedState,
) {
  const nodeWidth = 126;
  const gap = 118;
  const count = visual.values.length;
  const total = count * nodeWidth + (count - 1) * gap;
  const startX = 145 + (1120 - total) / 2;
  const y = 474;
  const xAt = (index: number) => startX + index * (nodeWidth + gap);
  const links: string[] = [];
  for (let index = 0; index < count - 1; index++) {
    const leftX = xAt(index) + nodeWidth;
    const rightX = xAt(index + 1);
    if (state.reversed === index + 1) continue;
    if (state.reversed > index + 1) {
      links.push(`<line x1="${rightX}" y1="${y + 41}" x2="${leftX + 16}" y2="${y + 41}" stroke="#79E1BC" stroke-width="3"/>
        <path d="M ${leftX + 9} ${y + 41} l 18 -10 v 20 z" fill="#79E1BC"/>`);
    } else {
      links.push(`<line x1="${leftX}" y1="${y + 41}" x2="${rightX - 16}" y2="${y + 41}" stroke="#668C80" stroke-width="3"/>
        <path d="M ${rightX - 9} ${y + 41} l -18 -10 v 20 z" fill="#668C80"/>`);
    }
  }
  const nodes = visual.values
    .map((value, index) => {
      const active = state.current === index;
      const previous = state.previous === index;
      return `<g>
        <rect x="${xAt(index)}" y="${y}" width="${nodeWidth}" height="82" rx="18" fill="${active ? "#1E6B57" : "#153D34"}" stroke="${active ? "#8FECCD" : previous ? "#BDA8FF" : "#316556"}" stroke-width="${active ? 3 : 2}"/>
        <text x="${xAt(index) + nodeWidth / 2}" y="${y + 53}" font-family="${fontMono}" font-size="36" text-anchor="middle" fill="#E5FFF7">${value}</text>
        <text x="${xAt(index) + nodeWidth / 2}" y="${y + 112}" font-family="${fontMono}" font-size="14" text-anchor="middle" fill="#668C80">node ${index}</text>
      </g>`;
    })
    .join("");
  const pointer = (
    label: string,
    index: number | undefined,
    tone: VisualTone,
    row: number,
  ) => {
    if (index === undefined) return "";
    const toneColor = tones[tone];
    const x = index >= count ? xAt(count - 1) + nodeWidth + 75 : xAt(index) + nodeWidth / 2;
    const pointerY = 393 + row * 46;
    return `<path d="M ${x} ${pointerY + 40} l -8 -13 h 16 z" fill="${toneColor.main}"/>
      <rect x="${x - 43}" y="${pointerY}" width="86" height="31" rx="15" fill="${toneColor.main}"/>
      <text x="${x}" y="${pointerY + 21}" font-family="${fontMono}" font-size="14" font-weight="700" text-anchor="middle" fill="#092B22">${label}</text>`;
  };
  const nullNode =
    state.reversed < count
      ? `<text x="${xAt(count - 1) + nodeWidth + 62}" y="${y + 50}" font-family="${fontMono}" font-size="18" text-anchor="middle" fill="#789B90">null</text>`
      : "";
  return `${links.join("")}${nodes}${nullNode}
    ${pointer("prev", state.previous, "violet", 0)}
    ${pointer("current", state.current, "mint", 1)}
    ${pointer("next", state.next, "blue", 2)}`;
}

function renderAlgorithm(
  visual: AlgorithmVisual,
  previousStep: number,
  currentStep: number,
  transition: number,
  beat: LessonBeat,
) {
  const previousIndex = clamp(previousStep, 0, visual.states.length - 1);
  const currentIndex = clamp(currentStep, 0, visual.states.length - 1);
  const previous = visual.states[previousIndex];
  const current = visual.states[currentIndex];
  let markup = "";
  let stateLine = current.result ?? "观察当前状态";
  let chips = "chips" in current ? current.chips ?? [] : [];

  if (visual.kind === "array") {
    const state = interpolateArrayState(previous, current, transition);
    stateLine = state.result ?? stateLine;
    chips = state.chips ?? [];
    markup = renderArrayVisual(visual, state);
  } else if (visual.kind === "sequence") {
    markup = renderSequenceVisual(visual, current);
  } else if (visual.kind === "intervals") {
    markup = renderIntervalsVisual(visual, current as IntervalState);
  } else if (visual.kind === "tree") {
    markup = renderTreeVisual(visual, current);
  } else {
    markup = renderLinkedVisual(visual, current as LinkedState);
  }

  const chipX = 1360;
  const chipY = 472;
  const chipMarkup = chips
    .slice(0, 2)
    .map((chip, index) =>
      renderChip(chip, chipX, chipY + index * 82, 394),
    )
    .join("");
  return `
    <rect x="113" y="252" width="1200" height="556" rx="28" fill="#0B241E" stroke="#214A3F" stroke-width="2"/>
    <text x="152" y="298" font-family="${fontBody}" font-size="15" fill="#78A193" letter-spacing="2">STATE VIEW · ${escapeXml(visual.kind.toUpperCase())}</text>
    ${markup}
    ${renderAside(beat.aside, stateLine)}
    ${chipMarkup}`;
}

function renderConcept(
  items: Array<{ label: string; title: string; detail: string }>,
  step: number,
) {
  const positions = [125, 685, 1245];
  return items
    .map((item, index) => {
      const x = positions[index] ?? 125 + index * 560;
      const active = index <= step;
      const current = index === step;
      return `<g opacity="${active ? 1 : 0.34}">
        <rect x="${x}" y="356" width="500" height="318" rx="29" fill="${current ? "#194D3F" : "#123B31"}" stroke="${current ? "#79E1BC" : "#2B594C"}" stroke-width="${current ? 3 : 2}"/>
        <rect x="${x + 31}" y="387" width="${180 + item.label.length * 4}" height="34" rx="17" fill="${current ? "#236C58" : "#173E34"}"/>
        <text x="${x + 51}" y="${410}" font-family="${fontBody}" font-size="15" fill="${current ? "#B9F4E1" : "#84A99C"}">${escapeXml(item.label)}</text>
        <text x="${x + 32}" y="${493}" font-family="${fontDisplay}" font-size="35" fill="#F1FAF6">${escapeXml(truncate(item.title, 13))}</text>
        ${renderPlainLines(
          item.detail || "保持一个清晰、可验证的状态",
          x + 32,
          552,
          18,
          2,
          36,
          `font-family="${fontLight}" font-size="23" fill="#A8C4BA"`,
        )}
        <circle cx="${x + 448}" cy="${622}" r="18" fill="${current ? "#79E1BC" : "#21483E"}"/>
        <path d="m${x + 440} 622 6 6 11-13" fill="none" stroke="${current ? "#0D392E" : "#6C9185"}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      </g>`;
    })
    .join("") +
    [0, 1]
      .map((index) => {
        const x = 640 + index * 560;
        const active = index < step;
        return `<line x1="${x}" y1="514" x2="${x + 30}" y2="514" stroke="${active ? "#79E1BC" : "#365E53"}" stroke-width="4"/>
          <path d="M ${x + 24} 506 l 12 8 -12 8 z" fill="${active ? "#79E1BC" : "#365E53"}"/>`;
      })
      .join("");
}

function renderChecklist(items: string[], step: number) {
  return items
    .map((item, index) => {
      const x = index === 0 ? 126 : 975;
      const active = index === step;
      const completed = index < step;
      return `<g opacity="${active || completed ? 1 : 0.42}">
        <rect x="${x}" y="333" width="820" height="350" rx="30" fill="${active ? "#2D3125" : "#173229"}" stroke="${active ? "#F5C36D" : "#35574C"}" stroke-width="${active ? 3 : 2}"/>
        <circle cx="${x + 74}" cy="409" r="38" fill="${active ? "#584420" : "#274137"}"/>
        <text x="${x + 74}" y="422" font-family="${fontMono}" font-size="31" text-anchor="middle" fill="${active ? "#FFE2AD" : "#91AA9F"}">!</text>
        <text x="${x + 135}" y="402" font-family="${fontBody}" font-size="17" fill="${active ? "#F5C36D" : "#89A79D"}" letter-spacing="2">COMMON TRAP ${String(index + 1).padStart(2, "0")}</text>
        ${renderPlainLines(
          item,
          x + 65,
          514,
          24,
          3,
          48,
          `font-family="${fontDisplay}" font-size="34" fill="${active ? "#FFF4DC" : "#C2D4CD"}"`,
        )}
        <circle cx="${x + 738}" cy="613" r="24" fill="${completed ? "#79E1BC" : active ? "#F5C36D" : "#28473D"}"/>
        <path d="m${x + 727} 613 8 8 14-17" fill="none" stroke="${completed ? "#0D392E" : "#17342B"}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      </g>`;
    })
    .join("");
}

function renderRecap(
  items: Array<{ label: string; value: string; tone: VisualTone }>,
  beat: LessonBeat,
) {
  return (
    items
      .map((item, index) => {
        const tone = tones[item.tone];
        const x = 128 + index * 572;
        return `<g>
          <rect x="${x}" y="356" width="510" height="326" rx="30" fill="${tone.soft}" stroke="${tone.main}" stroke-opacity="0.55" stroke-width="2"/>
          <rect x="${x + 30}" y="389" width="${112 + item.label.length * 8}" height="35" rx="17" fill="${tone.main}" fill-opacity="0.16"/>
          <text x="${x + 51}" y="413" font-family="${fontBody}" font-size="16" fill="${tone.main}" letter-spacing="1">${escapeXml(item.label)}</text>
          ${renderPlainLines(
            item.value,
            x + 32,
            508,
            14.5,
            3,
            47,
            `font-family="${fontDisplay}" font-size="35" fill="${tone.ink}"`,
          )}
          <circle cx="${x + 447}" cy="630" r="19" fill="${tone.main}" fill-opacity="0.18" stroke="${tone.main}"/>
          <text x="${x + 447}" y="638" font-family="${fontMono}" font-size="22" text-anchor="middle" fill="${tone.main}">${index + 1}</text>
        </g>`;
      })
      .join("") +
    `<text x="145" y="747" font-family="${fontBody}" font-size="20" fill="#82AA9C">复盘口令 · ${escapeXml(beat.aside)}</text>`
  );
}

function highlightCode(line: string) {
  const pattern =
    /(\/\/.*$|'(?:\\.|[^'])*'|"(?:\\.|[^"])*")|(\b(?:const|let|var|function|return|if|else|for|while|of|in|new|class|true|false|null|undefined|continue|break|switch|case)\b)|(\b\d+(?:\.\d+)?\b)/g;
  const parts: string[] = [];
  let cursor = 0;
  for (const match of line.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      parts.push(
        `<tspan fill="#D5E7E0">${escapeXml(line.slice(cursor, index))}</tspan>`,
      );
    }
    const color = match[1]
      ? "#83B9A9"
      : match[2]
        ? "#C6B7FF"
        : "#FFAF9F";
    parts.push(`<tspan fill="${color}">${escapeXml(match[0])}</tspan>`);
    cursor = index + match[0].length;
  }
  if (cursor < line.length) {
    parts.push(`<tspan fill="#D5E7E0">${escapeXml(line.slice(cursor))}</tspan>`);
  }
  return parts.join("") || " ";
}

function renderCode(
  visual: Extract<LessonScene["visual"], { kind: "code" }>,
  step: number,
  transition: number,
  beat: LessonBeat,
) {
  const currentRange =
    visual.focusRanges[clamp(step, 0, visual.focusRanges.length - 1)] ?? [0, 0];
  const previousRange =
    visual.focusRanges[clamp(step - 1, 0, visual.focusRanges.length - 1)] ?? currentRange;
  const lineHeight = Math.min(23, 485 / Math.max(visual.lines.length, 1));
  const fontSize = Math.min(19, Math.max(15, lineHeight - 4));
  const yStart = 320;
  const focusStart = lerp(previousRange[0], currentRange[0], transition);
  const focusEnd = lerp(previousRange[1], currentRange[1], transition);
  const codeLines = visual.lines
    .map((line, index) => {
      const inFocus = index >= currentRange[0] && index <= currentRange[1];
      const x = 166;
      const y = yStart + index * lineHeight;
      return `<text x="132" y="${y}" font-family="${fontMono}" font-size="${Math.max(12, fontSize - 3)}" fill="${inFocus ? "#6EAE9B" : "#476A5F"}" text-anchor="end">${String(index + 1).padStart(2, "0")}</text>
        <text x="${x}" y="${y}" opacity="${inFocus ? 1 : 0.48}" font-family="${fontMono}" font-size="${fontSize}" xml:space="preserve">${highlightCode(line.replaceAll("\t", "  "))}</text>`;
    })
    .join("");
  return `
    <rect x="113" y="252" width="1210" height="556" rx="28" fill="#091B17" stroke="#214A3F" stroke-width="2"/>
    <rect x="1346" y="252" width="438" height="556" rx="28" fill="#123B31" stroke="#255448" stroke-width="2"/>
    <circle cx="147" cy="286" r="6" fill="#FF9584"/><circle cx="169" cy="286" r="6" fill="#F5C36D"/><circle cx="191" cy="286" r="6" fill="#79E1BC"/>
    <text x="1210" y="291" font-family="${fontMono}" font-size="14" fill="#6F9589" text-anchor="end">solution.js · 当前片段自动同步</text>
    <rect x="125" y="${yStart - lineHeight * 0.82 + focusStart * lineHeight}" width="1170" height="${Math.max(lineHeight, (focusEnd - focusStart + 1) * lineHeight)}" rx="10" fill="#79E1BC" fill-opacity="0.11" stroke="#79E1BC" stroke-opacity="0.42"/>
    <line x1="153" y1="307" x2="153" y2="770" stroke="#26483E"/>
    ${codeLines}
    <text x="1378" y="294" font-family="${fontBody}" font-size="15" fill="#82AA9C" letter-spacing="2">口头映射</text>
    ${renderPlainLines(
      beat.aside,
      1378,
      354,
      14,
      3,
      40,
      `font-family="${fontDisplay}" font-size="30" fill="#F1FAF6"`,
    )}
    <rect x="1377" y="493" width="376" height="1" fill="#2B594C"/>
    <text x="1378" y="535" font-family="${fontBody}" font-size="15" fill="#82AA9C" letter-spacing="2">代码阅读顺序</text>
    ${["变量代表什么", "循环如何推进", "何时更新答案"]
      .map(
        (label, index) => `<circle cx="1394" cy="${586 + index * 54}" r="14" fill="#1B4C3F" stroke="#5EB398"/>
          <text x="1394" y="${592 + index * 54}" font-family="${fontMono}" font-size="14" text-anchor="middle" fill="#B9F4E1">${index + 1}</text>
          <text x="1424" y="${592 + index * 54}" font-family="${fontLight}" font-size="22" fill="#C0D4CC">${label}</text>`,
      )
      .join("")}
    <text x="1378" y="756" font-family="${fontLight}" font-size="18" fill="#7DA395">${escapeXml(visual.caption)}</text>`;
}

function renderVisual(
  scene: LessonScene,
  beat: LessonBeat,
  previousStep: number,
  currentStep: number,
  transition: number,
) {
  const visual = scene.visual;
  switch (visual.kind) {
    case "array":
    case "sequence":
    case "intervals":
    case "tree":
    case "linked":
      return renderAlgorithm(
        visual,
        previousStep,
        currentStep,
        transition,
        beat,
      );
    case "concept":
      return `${renderConcept(visual.items, currentStep)}
        <rect x="125" y="721" width="1670" height="54" rx="19" fill="#102F28" stroke="#285247" stroke-width="2"/>
        <circle cx="159" cy="748" r="8" fill="#79E1BC"/>
        <text x="181" y="755" font-family="${fontLight}" font-size="21" fill="#C2D4CD">${escapeXml(beat.aside)}</text>`;
    case "code":
      return renderCode(visual, currentStep, transition, beat);
    case "checklist":
      return `${renderChecklist(visual.items, currentStep)}
        <rect x="125" y="721" width="1670" height="54" rx="19" fill="#102F28" stroke="#285247" stroke-width="2"/>
        <circle cx="159" cy="748" r="8" fill="#F5C36D"/>
        <text x="181" y="755" font-family="${fontLight}" font-size="21" fill="#C2D4CD">${escapeXml(beat.aside)}</text>`;
    case "recap":
      return renderRecap(visual.items, beat);
  }
}

export function renderLessonFrame(
  lesson: LessonSpec,
  timeline: LessonTimeline,
  time: number,
) {
  const safeTime = clamp(time, 0, Math.max(0, timeline.duration - 0.001));
  let sceneIndex = timeline.scenes.findIndex(
    (scene) => safeTime >= scene.start && safeTime < scene.end,
  );
  if (sceneIndex < 0) sceneIndex = timeline.scenes.length - 1;
  const scene = lesson.scenes[sceneIndex];
  const timing = timeline.scenes[sceneIndex];
  const localTime = safeTime - timing.start;
  let beatIndex = 0;
  for (let index = 0; index < timing.beats.length; index++) {
    if (localTime >= timing.beats[index].start) beatIndex = index;
  }
  const beat = scene.beats[beatIndex];
  const previousBeat = scene.beats[Math.max(0, beatIndex - 1)];
  const beatTiming = timing.beats[beatIndex];
  const localBeatTime = Math.max(0, localTime - beatTiming.start);
  const transition =
    beatIndex === 0 ? 1 : easeOut(localBeatTime / 0.55);
  const sceneProgress = clamp((safeTime - timing.start) / (timing.end - timing.start));
  const sceneEntrance = easeOut(localTime / 0.42);
  const visual = `<g opacity="${sceneEntrance}" transform="translate(0 ${(1 - sceneEntrance) * 12})">
    ${renderVisual(
      scene,
      beat,
      previousBeat.visualStep,
      beat.visualStep,
      transition,
    )}
  </g>`;
  const overallProgress = safeTime / Math.max(timeline.duration, 0.01);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#0B201B"/>
        <stop offset="0.55" stop-color="#0F2C24"/>
        <stop offset="1" stop-color="#0A1A16"/>
      </linearGradient>
      <radialGradient id="glow" cx="82%" cy="8%" r="55%">
        <stop offset="0" stop-color="#3A8D72" stop-opacity="0.22"/>
        <stop offset="1" stop-color="#0F2C24" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="titleGlow" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#79E1BC" stop-opacity="0.42"/>
        <stop offset="1" stop-color="#79E1BC" stop-opacity="0"/>
      </linearGradient>
      <pattern id="grid" width="54" height="54" patternUnits="userSpaceOnUse">
        <path d="M 54 0 L 0 0 0 54" fill="none" stroke="#9AD8C4" stroke-opacity="0.035" stroke-width="1"/>
      </pattern>
    </defs>
    <rect width="1920" height="1080" fill="url(#bg)"/>
    <rect width="1920" height="1080" fill="url(#glow)"/>
    <rect width="1920" height="1080" fill="url(#grid)"/>
    <circle cx="1782" cy="58" r="220" fill="none" stroke="#72CDAF" stroke-opacity="0.05" stroke-width="2"/>
    <circle cx="1782" cy="58" r="148" fill="none" stroke="#72CDAF" stroke-opacity="0.06" stroke-width="2"/>
    <rect x="94" y="179" width="260" height="7" rx="3" fill="url(#titleGlow)" opacity="0.55"/>
    ${renderTop(lesson, scene, sceneIndex, sceneProgress)}
    <rect x="84" y="247" width="1752" height="577" rx="34" fill="#0D261F" stroke="#21483E" stroke-width="2"/>
    ${visual}
    ${renderCaption(beat, localBeatTime)}
    <rect x="84" y="1023" width="1752" height="5" rx="2.5" fill="#21483E"/>
    <rect x="84" y="1023" width="${1752 * overallProgress}" height="5" rx="2.5" fill="#79E1BC"/>
    <text x="84" y="1056" font-family="${fontBody}" font-size="14" fill="#6F9589">FocusCode · ${escapeXml(lesson.pattern)} · ${escapeXml(lesson.timeComplexity)} / ${escapeXml(lesson.spaceComplexity)}</text>
    <text x="1836" y="1056" font-family="${fontBody}" font-size="14" fill="#6F9589" text-anchor="end">${Math.floor(safeTime / 60)
      .toString()
      .padStart(2, "0")}:${Math.floor(safeTime % 60)
      .toString()
      .padStart(2, "0")} / ${Math.floor(timeline.duration / 60)
      .toString()
      .padStart(2, "0")}:${Math.floor(timeline.duration % 60)
      .toString()
      .padStart(2, "0")}</text>
  </svg>`;
}
