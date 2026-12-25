// Lightweight AD <-> Bikram Sambat (BS) approximate calendar helper for 2026-2027 (2083-2084 BS)
// Includes exact month lengths for BS 2083 and BS 2084 for accurate dual-calendar display.

const BS_MONTHS_EN = [
  'Baisakh', 'Jestha', 'Ashadh', 'Shrawan', 'Bhadra', 'Ashwin',
  'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'
];

const BS_MONTHS_NE = [
  'वैशाख', 'जेठ', 'असार', 'साउन', 'भदौ', 'असोज',
  'कार्तिक', 'मंसिर', 'पुस', 'माघ', 'फागुन', 'चैत'
];

// BS 2083 starts on 2026-04-14 AD
// Month lengths for BS 2083 (2026-2027) and BS 2084 (2027-2028)
const BS_YEAR_DATA = {
  2083: {
    startAd: '2026-04-14',
    months: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // total 365
  },
  2084: {
    startAd: '2027-04-14',
    months: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // total 365
  },
};

const NEPALI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

export function toNepaliDigits(val) {
  return String(val).replace(/\d/g, (d) => NEPALI_DIGITS[Number(d)]);
}

export function formatNPR(amount, lang = 'en') {
  const formatted = Number(amount || 0).toLocaleString('en-IN');
  return lang === 'ne' ? `रु. ${toNepaliDigits(formatted)}` : `NPR ${formatted}`;
}

export function adToBs(adDateStr) {
  if (!adDateStr) return { year: 2084, month: 0, day: 1 };
  const target = new Date(`${adDateStr.slice(0, 10)}T00:00:00Z`);

  for (const year of [2084, 2083]) {
    const start = new Date(`${BS_YEAR_DATA[year].startAd}T00:00:00Z`);
    const diffDays = Math.floor((target - start) / 86400000);
    if (diffDays >= 0 && diffDays < 366) {
      let rem = diffDays;
      const months = BS_YEAR_DATA[year].months;
      for (let m = 0; m < months.length; m++) {
        if (rem < months[m]) {
          return { year, month: m, day: rem + 1 };
        }
        rem -= months[m];
      }
    }
  }
  return { year: 2084, month: 0, day: 1 };
}

export function formatDualDate(adDateStr, lang = 'en') {
  if (!adDateStr) return '—';
  const clean = adDateStr.slice(0, 10);
  const bs = adToBs(clean);
  if (lang === 'ne') {
    return `${toNepaliDigits(bs.year)} ${BS_MONTHS_NE[bs.month]} ${toNepaliDigits(bs.day)} (${clean})`;
  }
  return `${bs.year} ${BS_MONTHS_EN[bs.month]} ${bs.day} (${clean})`;
}

export function formatBsOnly(adDateStr, lang = 'en') {
  if (!adDateStr) return '—';
  const bs = adToBs(adDateStr.slice(0, 10));
  if (lang === 'ne') {
    return `${toNepaliDigits(bs.year)} ${BS_MONTHS_NE[bs.month]} ${toNepaliDigits(bs.day)}`;
  }
  return `${bs.year} ${BS_MONTHS_EN[bs.month]} ${bs.day}`;
}

export function daysBetween(adFrom, adTo) {
  const d1 = new Date(`${adFrom.slice(0, 10)}T00:00:00Z`);
  const d2 = new Date(`${adTo.slice(0, 10)}T00:00:00Z`);
  return Math.round((d2 - d1) / 86400000);
}
