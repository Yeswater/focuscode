import fs from "node:fs/promises";
import path from "node:path";
import { visualTutorials } from "../src/data/visualTutorials";
import { buildDrawioXml } from "../src/lib/drawio";

const outputDirectory = path.join(process.cwd(), "exports", "diagrams");
await fs.mkdir(outputDirectory, { recursive: true });

const manifest: Array<{
  topicId: string;
  title: string;
  pages: number;
  filename: string;
}> = [];

for (const tutorial of visualTutorials) {
  const filename = `${tutorial.topicId}-visual-tutorial.drawio`;
  await fs.writeFile(
    path.join(outputDirectory, filename),
    buildDrawioXml(tutorial),
    "utf8",
  );
  manifest.push({
    topicId: tutorial.topicId,
    title: tutorial.title,
    pages: tutorial.chapters.length,
    filename,
  });
}

await fs.writeFile(
  path.join(outputDirectory, "index.json"),
  JSON.stringify(
    {
      generatedAt: Date.now(),
      tutorials: manifest,
    },
    null,
    2,
  ),
  "utf8",
);

console.log(
  `FocusCode diagrams: ${manifest.length} files · ${manifest.reduce((sum, item) => sum + item.pages, 0)} pages`,
);
