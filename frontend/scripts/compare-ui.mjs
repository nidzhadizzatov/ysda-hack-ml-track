import sharp from "sharp";
import { mkdir } from "node:fs/promises";

await mkdir("artifacts", { recursive: true });
const source = "../docs/design/reference.png";
const implementation = "artifacts/desktop.png";
const left = await sharp(source).resize(1568, 1003).png().toBuffer();
const right = await sharp(implementation).resize(1568, 1003).png().toBuffer();
await sharp({
  create: { width: 3136, height: 1003, channels: 3, background: "#100d20" },
})
  .composite([
    { input: left, left: 0, top: 0 },
    { input: right, left: 1568, top: 0 },
  ])
  .png()
  .toFile("artifacts/comparison.png");
const sourceCard = await sharp(source)
  .extract({ left: 490, top: 160, width: 480, height: 630 })
  .resize(480, 630)
  .png()
  .toBuffer();
const actualCard = await sharp(implementation)
  .extract({ left: 485, top: 155, width: 480, height: 630 })
  .resize(480, 630)
  .png()
  .toBuffer();
await sharp({
  create: { width: 960, height: 630, channels: 3, background: "#100d20" },
})
  .composite([
    { input: sourceCard, left: 0, top: 0 },
    { input: actualCard, left: 480, top: 0 },
  ])
  .png()
  .toFile("artifacts/card-comparison.png");

// Latest reference applies to sidebar/header; the three-zone card arena stays.
const chromeSource = "../docs/design/ui-chrome-reference.png";
const chromeRegions = [
  { left: 0, top: 0, width: 166, height: 1003 },
  { left: 166, top: 0, width: 650, height: 195 },
];
for (const [index, region] of chromeRegions.entries()) {
  const pair = await Promise.all(
    [chromeSource, implementation].map((path) =>
      sharp(path).extract(region).png().toBuffer(),
    ),
  );
  await sharp({
    create: {
      width: region.width * 2,
      height: region.height,
      channels: 3,
      background: "#100d20",
    },
  })
    .composite(
      pair.map((input, i) => ({ input, left: i * region.width, top: 0 })),
    )
    .png()
    .toFile(`artifacts/chrome-${index}-comparison.png`);
}
