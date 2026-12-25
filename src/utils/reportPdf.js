import { jsPDF } from 'jspdf';
import { formatDualDate, formatNPR } from './bsDate';

const PAGE_W = 1240;
const PAGE_H = 1754; // A4 ratio at ~150 DPI
const MARGIN = 72;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FONT_FAMILY = "'IBM Plex Sans', 'Noto Sans Devanagari', system-ui, sans-serif";

function createPageCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { canvas, ctx };
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines = [];
  let line = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${line} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

/**
 * Render an insight-rich, Unicode-safe (English + Devanagari) multi-page PDF report
 * and trigger download via jsPDF.
 */
export function downloadCampaignReportPdf({
  config,
  lang,
  activeClock,
  reportType,
  filterSummary,
  reportData,
}) {
  const pages = [];
  let current = createPageCanvas();
  pages.push(current);
  let y = MARGIN;

  const ensureSpace = (neededHeight) => {
    if (y + neededHeight > PAGE_H - MARGIN - 40) {
      current = createPageCanvas();
      pages.push(current);
      y = MARGIN;
    }
  };

  const drawFooter = (ctx, pageNum, totalPages) => {
    ctx.strokeStyle = '#e5e3dc';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(MARGIN, PAGE_H - 54);
    ctx.lineTo(PAGE_W - MARGIN, PAGE_H - 54);
    ctx.stroke();

    ctx.fillStyle = '#666b70';
    ctx.font = `500 18px ${FONT_FAMILY}`;
    ctx.fillText(
      lang === 'ne'
        ? 'निष्पक्ष अभियान प्रतिवेदन · मतदाता राजनीतिक आस्था वा व्यक्तिगत प्रोफाइलिङ बिना'
        : 'NirvachanOps Privacy-First Report · No voter political profiling collected',
      MARGIN,
      PAGE_H - 28
    );
    const pageLabel = `${pageNum} / ${totalPages}`;
    const labelW = ctx.measureText(pageLabel).width;
    ctx.fillText(pageLabel, PAGE_W - MARGIN - labelW, PAGE_H - 28);
  };

  // Top Header Band
  const ctx0 = current.ctx;
  ctx0.fillStyle = '#19232f';
  ctx0.fillRect(MARGIN, y, CONTENT_W, 108);

  ctx0.fillStyle = '#f3d078';
  ctx0.font = `600 18px ${FONT_FAMILY}`;
  ctx0.fillText(
    `${lang === 'ne' ? config.localLevelNameNe : config.localLevelNameEn} · ${config.campaignId}`,
    MARGIN + 24,
    y + 34
  );

  ctx0.fillStyle = '#ffffff';
  ctx0.font = `700 30px ${FONT_FAMILY}`;
  ctx0.fillText(
    lang === 'ne'
      ? 'अभियान विश्लेषण तथा प्रतिवेदन (२०८४)'
      : 'Campaign Insights & Operations Report (2084 BS)',
    MARGIN + 24,
    y + 72
  );

  ctx0.fillStyle = '#cbd5e1';
  ctx0.font = `500 17px ${FONT_FAMILY}`;
  ctx0.fillText(
    `${formatDualDate(activeClock?.dateAd || '2027-04-19', lang)} · ${filterSummary}`,
    MARGIN + 24,
    y + 96
  );

  y += 134;

  // KPI Strip
  const { summary, insights, wardRows, priorityToles, topTopics } = reportData;
  const kpis = [
    {
      label: lang === 'ne' ? 'घरधुरी पहुँच' : 'Household Coverage',
      val: `${summary.coveragePct}%`,
      sub: `${summary.totalMet.toLocaleString()} / ${summary.totalEst.toLocaleString()}`,
    },
    {
      label: lang === 'ne' ? 'प्रमुख खर्च सीमा' : 'Mayor Spend Ceiling',
      val: `${summary.mayorLimitPct}%`,
      sub: formatNPR(summary.spendByPost.Mayor, lang),
    },
    {
      label: lang === 'ne' ? 'मतदान केन्द्र उपस्थिति' : 'Booth Agent Readiness',
      val: `${summary.checkedInAgents}/${reportData.filtered.pollingStations.length}`,
      sub: `${summary.turnoutPct}% turnout`,
    },
    {
      label: lang === 'ne' ? 'सक्रिय समस्या' : 'Filtered Issues',
      val: `${reportData.filtered.issues.length}`,
      sub: `${summary.missingReceiptsCount} missing receipts`,
    },
  ];

  const cardW = (CONTENT_W - 36) / 4;
  kpis.forEach((k, idx) => {
    const x = MARGIN + idx * (cardW + 12);
    current.ctx.fillStyle = '#faf9f5';
    current.ctx.strokeStyle = '#d4d2c9';
    current.ctx.lineWidth = 1.5;
    current.ctx.fillRect(x, y, cardW, 102);
    current.ctx.strokeRect(x, y, cardW, 102);

    current.ctx.fillStyle = '#5b6168';
    current.ctx.font = `600 17px ${FONT_FAMILY}`;
    current.ctx.fillText(k.label, x + 16, y + 28);

    current.ctx.fillStyle = '#111315';
    current.ctx.font = `700 32px ${FONT_FAMILY}`;
    current.ctx.fillText(k.val, x + 16, y + 66);

    current.ctx.fillStyle = '#666b70';
    current.ctx.font = `500 16px ${FONT_FAMILY}`;
    current.ctx.fillText(k.sub, x + 16, y + 90);
  });

  y += 130;

  // Section 1: Generated Insights
  const drawSectionHeading = (title) => {
    ensureSpace(64);
    const ctx = current.ctx;
    ctx.fillStyle = '#111315';
    ctx.font = `700 24px ${FONT_FAMILY}`;
    ctx.fillText(title, MARGIN, y + 24);
    ctx.strokeStyle = '#19232f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN, y + 36);
    ctx.lineTo(PAGE_W - MARGIN, y + 36);
    ctx.stroke();
    y += 52;
  };

  drawSectionHeading(lang === 'ne' ? 'मुख्य विश्लेषणात्मक निष्कर्ष' : 'Generated Operational Insights');

  const severityStyles = {
    critical: { bg: '#fdf2f2', border: '#9e1b24', title: '#82141c' },
    warning: { bg: '#fdf5e6', border: '#9a5b13', title: '#78490c' },
    positive: { bg: '#edf5f0', border: '#155739', title: '#155739' },
    info: { bg: '#edf1f6', border: '#162a45', title: '#162a45' },
  };

  for (const ins of insights) {
    const titleText = lang === 'ne' ? ins.titleNe : ins.titleEn;
    const detailText = lang === 'ne' ? ins.detailNe : ins.detailEn;
    current.ctx.font = `500 18px ${FONT_FAMILY}`;
    const detailLines = wrapText(current.ctx, detailText, CONTENT_W - 44);
    const boxH = 54 + detailLines.length * 25;

    ensureSpace(boxH + 14);
    const ctx = current.ctx;
    const st = severityStyles[ins.severity] || severityStyles.info;

    ctx.fillStyle = st.bg;
    ctx.fillRect(MARGIN, y, CONTENT_W, boxH);
    ctx.fillStyle = st.border;
    ctx.fillRect(MARGIN, y, 6, boxH);

    ctx.fillStyle = st.title;
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillText(titleText, MARGIN + 22, y + 30);

    ctx.fillStyle = '#2d3136';
    ctx.font = `500 18px ${FONT_FAMILY}`;
    detailLines.forEach((line, i) => {
      ctx.fillText(line, MARGIN + 22, y + 58 + i * 25);
    });

    y += boxH + 14;
  }

  // Section 2: Ward Performance Table
  if (reportType === 'all' || reportType === 'field' || reportType === 'polling') {
    drawSectionHeading(lang === 'ne' ? 'वडा अनुसार प्रगति तालिका' : 'Ward Performance Breakdown');
    const cols = [
      { label: lang === 'ne' ? 'वडा' : 'Ward', x: MARGIN + 12 },
      { label: lang === 'ne' ? 'घरधुरी पहुँच' : 'Coverage', x: MARGIN + 350 },
      { label: lang === 'ne' ? '२०७९ मतान्तर' : '2022 Margin', x: MARGIN + 560 },
      { label: lang === 'ne' ? '२०८४ लक्ष्य' : '2084 Target', x: MARGIN + 720 },
      { label: lang === 'ne' ? 'बाँकी समस्या' : 'Open Issues', x: MARGIN + 890 },
      { label: lang === 'ne' ? 'मतदान %' : 'Turnout', x: MARGIN + 1010 },
    ];

    ensureSpace(50);
    current.ctx.fillStyle = '#f4f3ef';
    current.ctx.fillRect(MARGIN, y, CONTENT_W, 40);
    current.ctx.fillStyle = '#5b6168';
    current.ctx.font = `700 17px ${FONT_FAMILY}`;
    cols.forEach((c) => current.ctx.fillText(c.label, c.x, y + 26));
    y += 42;

    for (const w of wardRows) {
      ensureSpace(40);
      const ctx = current.ctx;
      ctx.strokeStyle = '#eceae3';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN, y + 36);
      ctx.lineTo(PAGE_W - MARGIN, y + 36);
      ctx.stroke();

      ctx.fillStyle = '#111315';
      ctx.font = `600 17px ${FONT_FAMILY}`;
      ctx.fillText(lang === 'ne' ? w.nameNe : w.nameEn, cols[0].x, y + 24);
      ctx.font = `500 17px ${FONT_FAMILY}`;
      ctx.fillText(`${w.coveragePct}% (${w.householdsMet}/${w.householdsEst})`, cols[1].x, y + 24);
      ctx.fillText(w.margin2022 >= 0 ? `+${w.margin2022}` : `${w.margin2022}`, cols[2].x, y + 24);
      ctx.fillText(w.target2084Votes.toLocaleString(), cols[3].x, y + 24);
      ctx.fillText(`${w.openIssues}`, cols[4].x, y + 24);
      ctx.fillText(`${w.turnoutPct}%`, cols[5].x, y + 24);
      y += 38;
    }
    y += 18;
  }

  // Section 3: Priority Toles or Issues/Finance summary
  if (reportType === 'all' || reportType === 'field') {
    drawSectionHeading(lang === 'ne' ? 'प्राथमिकतामा रहेका टोलहरू' : 'Top Priority Toles to Walk');
    for (const tl of priorityToles.slice(0, 8)) {
      ensureSpace(36);
      const ctx = current.ctx;
      const left = Math.max(0, tl.householdsEst - tl.met - tl.doNotVisit);
      ctx.fillStyle = '#111315';
      ctx.font = `600 17px ${FONT_FAMILY}`;
      ctx.fillText(
        `${tl.wardId} · ${lang === 'ne' ? tl.nameNe : tl.nameEn} (${tl.rating.toUpperCase()})`,
        MARGIN + 10,
        y + 22
      );
      ctx.fillStyle = '#4a4f55';
      ctx.font = `500 17px ${FONT_FAMILY}`;
      ctx.fillText(
        `${tl.covPct}% · ${tl.turfTeamName} · ${left} left`,
        MARGIN + 610,
        y + 22
      );
      y += 32;
    }
    y += 14;
  }

  if ((reportType === 'all' || reportType === 'issues') && topTopics.length > 0) {
    drawSectionHeading(lang === 'ne' ? 'प्रमुख नागरिक समस्या विषयहरू' : 'Top Ground Issue Topics');
    for (const tp of topTopics.slice(0, 6)) {
      ensureSpace(34);
      const ctx = current.ctx;
      ctx.fillStyle = '#111315';
      ctx.font = `600 17px ${FONT_FAMILY}`;
      ctx.fillText(lang === 'ne' ? tp.topicNe : tp.topicEn, MARGIN + 10, y + 22);
      ctx.fillStyle = '#4a4f55';
      ctx.font = `500 17px ${FONT_FAMILY}`;
      ctx.fillText(
        `${tp.mentions} mentions · ${tp.cases} cases (${tp.urgent} urgent)`,
        MARGIN + 610,
        y + 22
      );
      y += 32;
    }
    y += 14;
  }

  if (reportType === 'all' || reportType === 'finance') {
    drawSectionHeading(lang === 'ne' ? 'आर्थिक सीमा र पारदर्शिता सारांश' : 'Campaign Finance & Ceiling Summary');
    const lines = [
      `Mayor Spend: ${formatNPR(summary.spendByPost.Mayor, lang)} (${summary.mayorLimitPct}% of ceiling)`,
      `Deputy Mayor Spend: ${formatNPR(summary.spendByPost['Deputy Mayor'], lang)} (${summary.deputyLimitPct}% of ceiling)`,
      `Ward Chair Spend: ${formatNPR(summary.spendByPost['Ward Chair'], lang)} (${summary.wardLimitPct}% of ceiling)`,
      `Paid Online Ads: ${formatNPR(summary.totalAdsSpend, lang)} (${reportData.filtered.ads.length} ads) · Missing Receipts: ${summary.missingReceiptsCount}`,
    ];
    for (const line of lines) {
      ensureSpace(34);
      current.ctx.fillStyle = '#2d3136';
      current.ctx.font = `500 18px ${FONT_FAMILY}`;
      current.ctx.fillText(line, MARGIN + 10, y + 22);
      y += 32;
    }
  }

  // Stamp footers on all pages and compile PDF
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  pages.forEach((p, idx) => {
    drawFooter(p.ctx, idx + 1, pages.length);
    if (idx > 0) pdf.addPage();
    const imgData = p.canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH);
  });

  const dateTag = activeClock?.dateAd || '2027-04-19';
  const filename = `${config.campaignId.toLowerCase()}_report_${reportType}_${dateTag}.pdf`;
  pdf.save(filename);
  return filename;
}
