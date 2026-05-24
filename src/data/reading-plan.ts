// src/data/reading-plan.ts
// ---------------------------------------------------------
// Dynamic reading plan generator.
//
// Generates balanced reading plans for any number of days,
// with optional starting chapter offset (for catch-up mode).
// Uses word counts per chapter to balance daily reading volume.
// ---------------------------------------------------------

import type { ChapterRef, DayEntry } from "../domain/models";

// ── Bible book metadata ──────────────────────────────────

interface BookMeta {
  /** Lowercase slug for the API ("genesis"). */
  key: string;
  /** Display name ("Genesis"). */
  name: string;
  /** Total chapters in this book. */
  chapters: number;
  /** Word counts per chapter (index 0 = chapter 1, KJV). */
  wordCounts: number[];
}

// Word counts sourced from KJV text for accurate reading-time balancing.
const BOOKS: BookMeta[] = [
  // ── Old Testament ──
  { key: "genesis", name: "Genesis", chapters: 50,
    wordCounts: [1912,1408,1464,1480,1074,1248,1244,1290,1346,1078,1292,1096,932,1266,956,904,1450,1770,2274,1038,1598,1308,1112,3734,1486,1898,2604,1322,1790,2194,2974,1702,1170,1616,1416,1796,2012,1766,1354,1254,3026,2024,2034,1798,1578,1670,2032,1318,1624,1426] },
  { key: "exodus", name: "Exodus", chapters: 40,
    wordCounts: [946,1380,1608,1868,1262,1546,1404,1980,2034,1866,676,3116,1410,1932,1454,2204,1028,1596,1424,1148,1880,1652,1792,990,1964,1968,1158,2560,2784,2054,904,2290,1424,2060,1652,1864,1540,1698,2096,1690] },
  { key: "leviticus", name: "Leviticus", chapters: 27,
    wordCounts: [1084,1008,1052,2372,1484,1862,2144,1992,1276,1262,2272,560,3818,3552,1868,2372,1134,1368,1936,1716,1228,1850,2500,1178,3280,2564,1960] },
  { key: "numbers", name: "Numbers", chapters: 36,
    wordCounts: [2702,1684,2628,2894,1842,1534,3926,1476,1476,1832,2276,782,1546,2430,2188,2744,710,2258,1398,1614,1964,2532,1528,1432,918,3074,1234,1608,1932,1028,2516,2104,1922,1280,2030,956] },
  { key: "deuteronomy", name: "Deuteronomy", chapters: 34,
    wordCounts: [2608,2150,1670,3046,1876,1332,1726,1148,1928,1238,1948,2196,1294,1446,1474,1506,1438,1260,1310,1420,1538,1852,1440,1468,1188,1338,1216,4312,1806,1334,2122,2834,1728,670] },
  { key: "joshua", name: "Joshua", chapters: 24,
    wordCounts: [1204,1596,1154,1472,1174,1910,1946,2488,1678,2846,1516,1010,1718,978,2128,516,1350,1560,1930,624,2110,2710,1212,2126] },
  { key: "judges", name: "Judges", chapters: 21,
    wordCounts: [2004,1460,1800,1584,1660,2786,1974,2132,3496,1018,2652,820,1634,1496,1448,2400,820,2150,2374,3096,1586] },
  { key: "ruth", name: "Ruth", chapters: 4,
    wordCounts: [1384,1602,1150,1348] },
  { key: "1samuel", name: "1 Samuel", chapters: 31,
    wordCounts: [1746,2348,1226,1620,926,1544,1076,1142,2170,1862,1034,1630,1532,3396,2012,1436,3638,1800,1432,2828,1064,1610,1750,1368,3100,1752,844,1748,902,1972,754] },
  { key: "2samuel", name: "2 Samuel", chapters: 24,
    wordCounts: [1494,1984,2412,930,1366,1578,1804,1014,830,1270,1794,2084,2526,2410,2334,1580,2022,2404,3098,1880,1742,2082,1942,1770] },
  { key: "1kings", name: "1 Kings", chapters: 22,
    wordCounts: [3182,3100,1766,1526,1112,2304,3230,4514,1732,1898,2622,2160,2352,2062,1990,2148,1442,3020,1514,3166,1868,3188] },
  { key: "2kings", name: "2 Kings", chapters: 25,
    wordCounts: [1402,1780,1796,2888,2128,2118,1706,2002,2572,2610,1554,1500,1662,1810,2244,1362,2550,2632,2478,1412,1542,1474,3126,1232,2086] },
  { key: "1chronicles", name: "1 Chronicles", chapters: 29,
    wordCounts: [1490,1826,796,1932,1422,2792,1722,1064,2048,794,2160,2240,868,754,1522,1776,1620,948,1336,688,1952,1240,1506,1114,1156,1538,1688,1788,2066] },
  { key: "2chronicles", name: "2 Chronicles", chapters: 36,
    wordCounts: [1126,1406,1074,1320,1026,3090,1576,1150,1890,1148,1024,1018,1316,928,1092,1024,978,2250,750,2456,1312,932,1634,1976,2104,1562,514,1862,2476,1878,1610,2328,1638,2634,1940,1600] },
  { key: "ezra", name: "Ezra", chapters: 10,
    wordCounts: [790,2188,1186,1734,1204,1706,1834,2058,1330,1976] },
  { key: "nehemiah", name: "Nehemiah", chapters: 13,
    wordCounts: [782,1448,1874,1564,1302,1238,2482,1474,2842,1346,1662,2024,2122] },
  { key: "esther", name: "Esther", chapters: 10,
    wordCounts: [1650,1742,1152,1092,1016,1086,786,1370,2098,196] },
  { key: "job", name: "Job", chapters: 42,
    wordCounts: [1426,800,1004,778,1050,1136,868,756,1208,864,780,924,860,870,1156,834,592,750,1120,1178,1182,1166,600,1054,180,450,830,990,894,1160,1574,868,1200,1370,562,1104,902,1492,1034,798,1114,956] },
  { key: "psalms", name: "Psalms", chapters: 150,
    wordCounts: [272,468,284,348,620,340,716,354,824,862,276,392,220,326,214,454,792,2050,626,370,554,1292,280,382,738,410,768,448,462,546,1054,528,728,754,1258,504,1514,822,628,872,570,632,300,950,694,452,336,484,772,846,674,368,340,246,984,470,498,532,766,478,312,502,438,436,622,702,240,1570,1474,216,1014,814,956,916,410,408,700,2656,622,704,650,254,574,526,450,678,240,642,1932,754,598,558,208,750,472,488,406,358,334,216,386,960,736,1320,1324,1614,1430,418,1144,316,394,356,320,212,554,594,66,980,5152,266,254,256,188,242,224,228,270,202,250,244,146,578,146,96,682,730,436,344,914,556,470,356,532,688,746,370,656,436,320,190] },
  { key: "proverbs", name: "Proverbs", chapters: 31,
    wordCounts: [1142,638,1200,920,762,1222,914,1194,596,1142,1150,1030,868,1200,1188,1186,1082,842,1108,1094,1146,1162,1234,1290,1162,1100,1036,1162,960,1394,1022] },
  { key: "ecclesiastes", name: "Ecclesiastes", chapters: 12,
    wordCounts: [812,1638,1138,830,1158,658,1384,1076,1150,910,584,830] },
  { key: "songofsolomon", name: "Song of Solomon", chapters: 8,
    wordCounts: [716,782,586,778,926,620,628,784] },
  { key: "isaiah", name: "Isaiah", chapters: 66,
    wordCounts: [1660,1236,1338,490,1974,900,1548,1260,1338,2078,1134,280,1262,1854,614,928,920,590,1590,376,922,1494,1032,1312,806,1176,884,1806,1596,2328,736,970,1286,1134,592,1462,2516,1290,560,1788,1788,1472,1522,1856,1604,708,1018,1298,1884,750,1574,834,928,996,832,782,1250,1168,1286,1380,776,806,1144,674,1592,1712] },
  { key: "jeremiah", name: "Jeremiah", chapters: 52,
    wordCounts: [1104,2238,1730,1784,1830,1718,2022,1540,1692,1468,1602,1222,1560,1456,1528,1438,1732,1452,1104,1230,1022,1738,2474,758,2432,1698,1576,1112,2076,1502,2674,2992,1738,1734,1366,2274,1326,2068,1252,1432,1370,1644,948,2546,306,1762,476,2522,2518,3076,3964,2342] },
  { key: "lamentations", name: "Lamentations", chapters: 5,
    wordCounts: [1648,1850,1888,1296,674] },
  { key: "ezekiel", name: "Ezekiel", chapters: 48,
    wordCounts: [1814,578,1754,1108,1266,978,1746,1342,914,1396,1488,1688,1608,1540,442,3900,1616,1942,764,3302,2140,1834,2890,1614,1142,1536,2034,1704,1522,1604,1468,2286,2294,2000,882,2444,1760,1646,2072,3212,1724,1224,1958,2200,1848,1868,1736,2162] },
  { key: "daniel", name: "Daniel", chapters: 12,
    wordCounts: [1270,3284,2172,2646,2182,1856,1954,1898,2174,1388,3496,892] },
  { key: "hosea", name: "Hosea", chapters: 14,
    wordCounts: [788,1480,344,1024,820,572,872,728,1024,1000,648,730,952,504] },
  { key: "joel", name: "Joel", chapters: 3,
    wordCounts: [1080,2024,1244] },
  { key: "amos", name: "Amos", chapters: 9,
    wordCounts: [1014,968,886,974,1382,896,1032,884,1190] },
  { key: "obadiah", name: "Obadiah", chapters: 1,
    wordCounts: [1466] },
  { key: "jonah", name: "Jonah", chapters: 4,
    wordCounts: [1168,472,546,758] },
  { key: "micah", name: "Micah", chapters: 7,
    wordCounts: [1082,914,756,964,966,1018,1314] },
  { key: "nahum", name: "Nahum", chapters: 3,
    wordCounts: [932,914,1124] },
  { key: "habakkuk", name: "Habakkuk", chapters: 3,
    wordCounts: [988,1324,1162] },
  { key: "zephaniah", name: "Zephaniah", chapters: 3,
    wordCounts: [1194,988,1308] },
  { key: "haggai", name: "Haggai", chapters: 2,
    wordCounts: [978,1376] },
  { key: "zechariah", name: "Zechariah", chapters: 14,
    wordCounts: [1276,652,638,854,722,876,872,1554,1144,870,1140,1030,708,1710] },
  { key: "malachi", name: "Malachi", chapters: 4,
    wordCounts: [1074,1242,1198,372] },

  // ── New Testament ──
  { key: "matthew", name: "Matthew", chapters: 28,
    wordCounts: [948,1244,778,1122,2176,1596,1264,1558,1690,1842,1346,2348,2750,1452,1576,1384,1246,1746,1450,1564,2262,1666,1670,2102,1994,3266,2736,850] },
  { key: "mark", name: "Mark", chapters: 16,
    wordCounts: [1860,1448,1330,1854,1904,2648,1618,1694,2340,2452,1564,2128,1664,3208,1832,906] },
  { key: "luke", name: "Luke", chapters: 24,
    wordCounts: [3168,2188,2034,2052,1910,2468,2428,2880,2936,1994,2672,2828,1738,1634,1456,1508,1624,1740,2098,1916,1646,2816,2250,2118] },
  { key: "john", name: "John", chapters: 21,
    wordCounts: [2020,1028,1538,2196,2012,3020,2014,2618,1758,1644,2318,2134,1658,1464,1226,1578,1272,1900,2034,1508,1388] },
  { key: "acts", name: "Acts", chapters: 28,
    wordCounts: [1324,2048,1272,1738,2062,714,2866,1766,2100,2224,1340,1328,2552,1258,1858,1894,1720,1336,1954,1772,2134,1546,1842,1280,1422,1562,2066,1636] },
  { key: "romans", name: "Romans", chapters: 16,
    wordCounts: [1428,1208,1124,1092,960,968,1210,1806,1438,922,1636,794,722,1050,1484,1002] },
  { key: "1corinthians", name: "1 Corinthians", chapters: 16,
    wordCounts: [1298,746,918,1018,642,930,1918,618,1342,1334,1436,1186,540,1774,2332,892] },
  { key: "2corinthians", name: "2 Corinthians", chapters: 13,
    wordCounts: [1182,802,778,812,974,714,904,1136,710,874,1436,1178,630] },
  { key: "galatians", name: "Galatians", chapters: 6,
    wordCounts: [906,1146,1296,1220,894,706] },
  { key: "ephesians", name: "Ephesians", chapters: 6,
    wordCounts: [1016,906,820,1234,1128,940] },
  { key: "philippians", name: "Philippians", chapters: 4,
    wordCounts: [1264,1202,966,934] },
  { key: "colossians", name: "Colossians", chapters: 4,
    wordCounts: [1312,1006,914,726] },
  { key: "1thessalonians", name: "1 Thessalonians", chapters: 5,
    wordCounts: [506,958,590,792,828] },
  { key: "2thessalonians", name: "2 Thessalonians", chapters: 3,
    wordCounts: [582,762,700] },
  { key: "1timothy", name: "1 Timothy", chapters: 6,
    wordCounts: [864,494,648,620,940,922] },
  { key: "2timothy", name: "2 Timothy", chapters: 4,
    wordCounts: [876,1012,594,850] },
  { key: "titus", name: "Titus", chapters: 3,
    wordCounts: [674,530,588] },
  { key: "philemon", name: "Philemon", chapters: 1,
    wordCounts: [860] },
  { key: "hebrews", name: "Hebrews", chapters: 13,
    wordCounts: [676,944,724,808,642,850,1214,774,1356,1568,1844,1392,1002] },
  { key: "james", name: "James", chapters: 5,
    wordCounts: [1088,1056,756,738,970] },
  { key: "1peter", name: "1 Peter", chapters: 5,
    wordCounts: [1194,1098,1102,958,600] },
  { key: "2peter", name: "2 Peter", chapters: 3,
    wordCounts: [976,1162,968] },
  { key: "1john", name: "1 John", chapters: 5,
    wordCounts: [494,1472,1068,960,1040] },
  { key: "2john", name: "2 John", chapters: 1,
    wordCounts: [596] },
  { key: "3john", name: "3 John", chapters: 1,
    wordCounts: [588] },
  { key: "jude", name: "Jude", chapters: 1,
    wordCounts: [1216] },
  { key: "revelation", name: "Revelation", chapters: 22,
    wordCounts: [1184,1604,1316,696,870,1080,982,794,1184,706,1160,994,1076,1302,504,1134,1044,1494,1268,954,1498,1146] },
];

// ── Plan generator ───────────────────────────────────────

interface ChapterWithMeta extends ChapterRef {
  wordCount: number;
}

/** Build the flat list of every chapter with word count. */
function buildAllChapters(): ChapterWithMeta[] {
  const all: ChapterWithMeta[] = [];
  for (const book of BOOKS) {
    for (let ch = 1; ch <= book.chapters; ch++) {
      all.push({
        book: book.key,
        bookDisplay: book.name,
        chapter: ch,
        wordCount: book.wordCounts[ch - 1] ?? 1000,
      });
    }
  }
  return all;
}

const ALL_CHAPTERS = buildAllChapters();

/**
 * Generates a reading plan for the given number of days,
 * starting from a specific chapter index in the Bible.
 * Balances daily reading volume using word counts.
 */
export function generatePlan(totalDays: number = 365, startChapterIndex: number = 0): DayEntry[] {
  const chapters = ALL_CHAPTERS.slice(startChapterIndex);
  if (chapters.length === 0 || totalDays <= 0) return [];

  const totalWords = chapters.reduce((s, c) => s + c.wordCount, 0);
  const MIN_CHAPTERS_PER_DAY = 1;

  // ── Pass 1: Distribute chapters by adaptive word-count target ──
  // Each day recalculates its target from the remaining words/days,
  // preventing the tail from collapsing to the minimum.
  const slots: number[][] = [];
  let cursor = 0;
  let wordsUsed = 0;

  for (let day = 0; day < totalDays && cursor < chapters.length; day++) {
    const dayTarget = (totalWords - wordsUsed) / (totalDays - day);
    let dayWords = 0;
    const startCursor = cursor;

    while (cursor < chapters.length) {
      const chaptersSoFar = cursor - startCursor;
      const next = chapters[cursor].wordCount;
      // Stop if overshooting (but always add at least MIN_CHAPTERS_PER_DAY)
      if (chaptersSoFar >= MIN_CHAPTERS_PER_DAY &&
          dayWords + next > dayTarget * 1.3 && dayWords >= dayTarget * 0.5) {
        break;
      }
      dayWords += next;
      wordsUsed += next;
      cursor++;
      if (chaptersSoFar >= MIN_CHAPTERS_PER_DAY - 1 && dayWords >= dayTarget) break;
    }

    slots.push(
      Array.from({ length: cursor - startCursor }, (_, i) => startCursor + i)
    );
  }

  // Append any leftover chapters to the last slot
  if (cursor < chapters.length && slots.length > 0) {
    const last = slots[slots.length - 1];
    while (cursor < chapters.length) {
      last.push(cursor);
      cursor++;
    }
  }

  // ── Pass 2: Enforce MIN_CHAPTERS_PER_DAY ──
  // Forward: pull from next day's start
  for (let i = 0; i < slots.length - 1; i++) {
    while (slots[i].length < MIN_CHAPTERS_PER_DAY && slots[i + 1].length > MIN_CHAPTERS_PER_DAY) {
      slots[i].push(slots[i + 1].shift()!);
    }
  }
  // Backward: pull from previous day's end
  for (let i = slots.length - 1; i > 0; i--) {
    while (slots[i].length < MIN_CHAPTERS_PER_DAY && slots[i - 1].length > MIN_CHAPTERS_PER_DAY) {
      slots[i].unshift(slots[i - 1].pop()!);
    }
  }

  // Build day entries (skip any empty slots)
  const days: DayEntry[] = [];
  for (const slot of slots) {
    if (slot.length === 0) continue;
    const dayNum = days.length + 1;
    const refs = slot.map((idx) => ({
      book: chapters[idx].book,
      bookDisplay: chapters[idx].bookDisplay,
      chapter: chapters[idx].chapter,
    }));
    days.push({ day: dayNum, label: buildLabel(dayNum, refs), chapters: refs });
  }

  return days;
}

/** Builds a compact label from a list of chapter refs. */
function buildLabel(day: number, refs: ChapterRef[]): string {
  if (refs.length === 0) return `Day ${day}`;

  const groups: { book: string; start: number; end: number }[] = [];
  let current = { book: refs[0].bookDisplay, start: refs[0].chapter, end: refs[0].chapter };

  for (let i = 1; i < refs.length; i++) {
    const r = refs[i];
    if (r.bookDisplay === current.book && r.chapter === current.end + 1) {
      current.end = r.chapter;
    } else {
      groups.push({ ...current });
      current = { book: r.bookDisplay, start: r.chapter, end: r.chapter };
    }
  }
  groups.push(current);

  const parts = groups.map((g) =>
    g.start === g.end
      ? `${g.book} ${g.start}`
      : `${g.book} ${g.start}–${g.end}`
  );

  return `Day ${day}: ${parts.join(", ")}`;
}

// ── Module-level active plan ─────────────────────────────

let activePlan: DayEntry[] = generatePlan(365, 0);
let activeTotalDays = 365;

/** The standard 365-day whole-Bible plan (for progress tracking in catch-up). */
let originalPlan: DayEntry[] = activePlan;

export function setActivePlan(plan: DayEntry[], totalDays: number): void {
  activePlan = plan;
  activeTotalDays = totalDays;
}

export function getActivePlan(): DayEntry[] {
  return activePlan;
}

export function getActiveTotalDays(): number {
  return activeTotalDays;
}

export function setOriginalPlan(plan: DayEntry[]): void {
  originalPlan = plan;
}

export function getOriginalPlan(): DayEntry[] {
  return originalPlan;
}

/**
 * Compute how many days of the original 365-day plan are fully covered
 * by having read chapters 0..(totalChaptersRead - 1).
 */
export function computeOriginalProgress(totalChaptersRead: number): number {
  let chaptersAccum = 0;
  let daysComplete = 0;
  for (const day of originalPlan) {
    chaptersAccum += day.chapters.length;
    if (chaptersAccum <= totalChaptersRead) {
      daysComplete = day.day;
    } else {
      break;
    }
  }
  return daysComplete;
}

/**
 * Find which day in the original plan contains a given chapter index.
 * Returns the day number (1-indexed), or 0 if not found.
 */
export function findOriginalPlanDay(chapterIndex: number): number {
  let chaptersAccum = 0;
  for (const day of originalPlan) {
    const prevAccum = chaptersAccum;
    chaptersAccum += day.chapters.length;
    if (chapterIndex >= prevAccum && chapterIndex < chaptersAccum) {
      return day.day;
    }
  }
  return 0;
}

// ── Backwards-compatible exports ─────────────────────────

/** The default 365-day reading plan (used by tests). */
export const READING_PLAN: DayEntry[] = activePlan;

/** Get a specific day's entry from the active plan (1-indexed). */
export function getDayEntry(dayNumber: number): DayEntry | null {
  if (dayNumber < 1 || dayNumber > activePlan.length) return null;
  return activePlan[dayNumber - 1];
}

// ── Configurable day reset hour ──────────────────────────
// Default 3 = day rolls over at 3 AM. Before 3 AM counts as previous day.
let resetHourOffset = 3;

export function setResetHour(hour: number): void {
  resetHourOffset = Math.max(0, Math.min(6, hour));
}

export function getResetHour(): number {
  return resetHourOffset;
}

/**
 * Returns the current "reading day" date, adjusted so that the day
 * rolls over at the configured reset hour instead of midnight.
 * Before the reset hour, it still counts as the previous day.
 */
export function getReadingDate(now: Date = new Date()): Date {
  const adjusted = new Date(now.getTime() - resetHourOffset * 60 * 60 * 1000);
  adjusted.setHours(0, 0, 0, 0);
  return adjusted;
}

/** Calculate which day of the plan the user is on, based on their start date. */
export function calculatePlanDay(startDate: Date, today: Date = new Date(), maxDays?: number): number {
  const msPerDay = 86_400_000;
  const readingToday = getReadingDate(today);
  const readingStart = getReadingDate(startDate);
  const diffMs = readingToday.getTime() - readingStart.getTime();
  const diffDays = Math.floor(diffMs / msPerDay);
  const cap = maxDays ?? activeTotalDays;
  return Math.max(1, Math.min(cap, diffDays + 1));
}

/**
 * Find the chapter index for a given book + chapter in the flat list.
 * Returns -1 if not found.
 */
export function findChapterIndex(bookKey: string, chapter: number): number {
  return ALL_CHAPTERS.findIndex((c) => c.book === bookKey && c.chapter === chapter);
}

/** Get the total number of chapters remaining from a given index. */
export function getChaptersFromIndex(startIndex: number): number {
  return Math.max(0, ALL_CHAPTERS.length - startIndex);
}

/** Total chapters in the Bible. */
export const TOTAL_CHAPTERS = BOOKS.reduce((sum, b) => sum + b.chapters, 0); // 1,189

/** Export book metadata for other uses. */
export { BOOKS };
