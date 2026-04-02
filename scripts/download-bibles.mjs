#!/usr/bin/env node
// scripts/download-bibles.mjs
// Downloads all chapters for NIV, ESV, NKJV from bolls.life
// and saves them as bundled JSON files in src/data/bibles/.
//
// Usage: node scripts/download-bibles.mjs

import { writeFileSync, existsSync, readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "src", "data", "bibles");

const VERSIONS = ["NIV", "ESV", "NKJV"];
const FETCH_DELAY_MS = 120;

// Book metadata: [slug, bookId, chapterCount]
const BOOKS = [
  ["genesis", 1, 50], ["exodus", 2, 40], ["leviticus", 3, 27],
  ["numbers", 4, 36], ["deuteronomy", 5, 34], ["joshua", 6, 24],
  ["judges", 7, 21], ["ruth", 8, 4], ["1samuel", 9, 31],
  ["2samuel", 10, 24], ["1kings", 11, 22], ["2kings", 12, 25],
  ["1chronicles", 13, 29], ["2chronicles", 14, 36], ["ezra", 15, 10],
  ["nehemiah", 16, 13], ["esther", 17, 10], ["job", 18, 42],
  ["psalms", 19, 150], ["proverbs", 20, 31], ["ecclesiastes", 21, 12],
  ["songofsolomon", 22, 8], ["isaiah", 23, 66], ["jeremiah", 24, 52],
  ["lamentations", 25, 5], ["ezekiel", 26, 48], ["daniel", 27, 12],
  ["hosea", 28, 14], ["joel", 29, 3], ["amos", 30, 9],
  ["obadiah", 31, 1], ["jonah", 32, 4], ["micah", 33, 7],
  ["nahum", 34, 3], ["habakkuk", 35, 3], ["zephaniah", 36, 3],
  ["haggai", 37, 2], ["zechariah", 38, 14], ["malachi", 39, 4],
  ["matthew", 40, 28], ["mark", 41, 16], ["luke", 42, 24],
  ["john", 43, 21], ["acts", 44, 28], ["romans", 45, 16],
  ["1corinthians", 46, 16], ["2corinthians", 47, 13], ["galatians", 48, 6],
  ["ephesians", 49, 6], ["philippians", 50, 4], ["colossians", 51, 4],
  ["1thessalonians", 52, 5], ["2thessalonians", 53, 3], ["1timothy", 54, 6],
  ["2timothy", 55, 4], ["titus", 56, 3], ["philemon", 57, 1],
  ["hebrews", 58, 13], ["james", 59, 5], ["1peter", 60, 5],
  ["2peter", 61, 3], ["1john", 62, 5], ["2john", 63, 1],
  ["3john", 64, 1], ["jude", 65, 1], ["revelation", 66, 22],
];

const TOTAL_CHAPTERS = BOOKS.reduce((s, b) => s + b[2], 0); // 1189

function toDisplayName(slug) {
  const match = slug.match(/^(\d+)?(.+)$/);
  if (!match) return slug;
  const prefix = match[1] ? `${match[1]} ` : "";
  const name = match[2].charAt(0).toUpperCase() + match[2].slice(1);
  return `${prefix}${name}`;
}

// Books where <br/> tags represent genuine poetry line breaks.
const POETRY_BOOKS = new Set([
  "job", "psalms", "proverbs", "ecclesiastes", "songofsolomon",
  "isaiah", "jeremiah", "lamentations", "ezekiel", "daniel",
  "hosea", "joel", "amos", "obadiah", "jonah", "micah",
  "nahum", "habakkuk", "zephaniah", "haggai", "zechariah", "malachi",
]);

function looksLikeHeading(candidate) {
  if (candidate.length === 0 || candidate.length >= 80) return false;
  if (!/^[A-Z"]/.test(candidate)) return false;
  if (/[,;]\s*$/.test(candidate)) return false;
  const words = candidate.split(/\s+/);
  if (candidate.endsWith(".") && words.length > 8) return false;
  const firstWord = words[0].toLowerCase().replace(/[^a-z]/g, "");
  const poetryStarters = new Set(["and","but","or","for","nor","yet","so","then","that","who","whom","whose","which"]);
  if (poetryStarters.has(firstWord)) return false;
  return true;
}

function parseBollsVerse(v, isPoetryChapter) {
  const raw = v.text;
  let heading;
  let text = raw;
  let paragraphStart = false;

  // 1. Explicit HTML heading tags — always accepted
  const hMatch = raw.match(/^<(?:h[2-5]|b)>([^<]+)<\/(?:h[2-5]|b)>\s*(?:<br\s*\/?>)?\s*/i);
  if (hMatch) {
    heading = hMatch[1].trim();
    text = raw.slice(hMatch[0].length);
    paragraphStart = true;
  }

  // 2. <br/> heading heuristic (skip in poetry chapters)
  if (!heading && !isPoetryChapter) {
    const brMatch = raw.match(/^([^<]+?)<br\s*\/?>\s*/i);
    if (brMatch) {
      const candidate = brMatch[1].trim();
      if (looksLikeHeading(candidate)) {
        heading = candidate;
        text = raw.slice(brMatch[0].length);
        paragraphStart = true;
      }
    }
  }

  // Detect poetry: only split into lines in poetry chapters
  let poetryLines;
  if (isPoetryChapter && text.includes("<br")) {
    const lines = text
      .split(/<br\s*\/?>/i)
      .map((l) => l.replace(/<[^>]*>/g, " ").replace(/\s{2,}/g, " ").trim())
      .filter((l) => l.length > 0);
    if (lines.length > 1) {
      poetryLines = lines;
      text = lines.join(" ");
    } else {
      text = lines[0] ?? "";
    }
  } else {
    text = text.replace(/<[^>]*>/g, " ").replace(/\s{2,}/g, " ").trim();
  }

  const result = { verse: v.verse, text };
  if (heading) result.heading = heading;
  if (paragraphStart) result.paragraphStart = true;
  if (poetryLines) result.poetryLines = poetryLines;
  return result;
}

function insertHeuristicParagraphs(verses) {
  let sinceBreak = 0;
  for (let i = 1; i < verses.length; i++) {
    sinceBreak++;
    if (sinceBreak >= 5) {
      const prevText = verses[i - 1]?.text ?? "";
      const endsNaturally = /[.!?:;][\s"'\u201d]*$/.test(prevText);
      if (endsNaturally || sinceBreak >= 7) {
        verses[i].paragraphStart = true;
        sinceBreak = 0;
      }
    }
  }
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchChapter(version, bookId, chapter) {
  const url = `https://bolls.life/get-chapter/${version}/${bookId}/${chapter}/`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function downloadVersion(version) {
  const outPath = join(OUT_DIR, `${version.toLowerCase()}.json`);

  // Load existing progress if any
  let data = {};
  if (existsSync(outPath)) {
    try {
      data = JSON.parse(readFileSync(outPath, "utf-8"));
    } catch { data = {}; }
  }

  let done = 0;
  let fetched = 0;

  for (const [slug, bookId, chapterCount] of BOOKS) {
    if (!data[slug]) data[slug] = {};

    for (let ch = 1; ch <= chapterCount; ch++) {
      done++;

      // Skip if already downloaded
      if (data[slug][ch]) {
        continue;
      }

      // Fetch
      let attempts = 0;
      while (attempts < 5) {
        try {
          const json = await fetchChapter(version, bookId, ch);

          // Detect poetry chapters: must be a known poetry book AND >65% <br/>
          const brCount = json.filter((v) => v.text.includes("<br")).length;
          const isPoetryChapter =
            POETRY_BOOKS.has(slug) && json.length > 0 && brCount / json.length > 0.65;

          const verses = json.map((v) =>
            parseBollsVerse(v, isPoetryChapter)
          );

          const hasParagraphs = verses.some((v) => v.paragraphStart);
          if (!hasParagraphs && verses.length > 6) {
            insertHeuristicParagraphs(verses);
          }

          data[slug][ch] = {
            book: slug,
            bookDisplay: toDisplayName(slug),
            chapter: ch,
            verses,
          };

          fetched++;
          break;
        } catch (err) {
          attempts++;
          if (attempts >= 5) {
            console.error(`  FAILED: ${version} ${slug} ${ch}: ${err.message}`);
            break;
          }
          await delay(2000);
        }
      }

      // Save progress every 50 chapters
      if (fetched % 50 === 0 && fetched > 0) {
        writeFileSync(outPath, JSON.stringify(data));
        process.stdout.write(`\r  ${version}: ${done}/${TOTAL_CHAPTERS} (${fetched} fetched)`);
      }

      await delay(FETCH_DELAY_MS);
    }
  }

  // Final save
  writeFileSync(outPath, JSON.stringify(data));
  console.log(`\n  ${version}: complete (${fetched} new chapters fetched)`);
}

async function main() {
  console.log(`Downloading ${VERSIONS.length} versions × ${TOTAL_CHAPTERS} chapters...`);
  console.log(`Output: ${OUT_DIR}/\n`);

  for (const version of VERSIONS) {
    console.log(`Starting ${version}...`);
    await downloadVersion(version);
  }

  console.log("\nDone! Files saved:");
  for (const v of VERSIONS) {
    console.log(`  src/data/bibles/${v.toLowerCase()}.json`);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
