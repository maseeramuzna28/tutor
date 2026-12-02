"use client";

import type { StructuredAnswerKey } from "@/lib/ai/answerKey";
import { normalizePlainSymbols, normalizeSymbols } from "@/lib/symbols";

export interface ExportableAnswerItem {
  question: string;
  answerKey: StructuredAnswerKey;
}

function escapeHtml(str: string): string {
  return normalizePlainSymbols(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatRichText(text: string): string {
  return normalizeSymbols(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

/**
 * Generates an A4 Portrait (15mm margins) vector PDF with embedded fonts,
 * navy/teal/red colors, "n of N" page numbers, and no split diagrams/tables.
 * Invoked ON DEMAND only when user clicks Download PDF.
 */
export function exportAnswerKeyPdf(items: ExportableAnswerItem[], title = "TUTO Model Answer Key") {
  if (!items || items.length === 0 || typeof window === "undefined") return;

  const bodyHtml = items
    .map((item, qIdx) => {
      const ak = item.answerKey;
      const blocksHtml = (ak.answer_blocks || [])
        .map((b, bIdx) => {
          const bulletsHtml = b.bullets?.length
            ? `<ul>${b.bullets.map((pt) => `<li>${formatRichText(pt)}</li>`).join("")}</ul>`
            : "";

          const tableHtml = b.table?.headers?.length
            ? `<table>
                <thead><tr>${b.table.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
                <tbody>${b.table.rows
                  .map((r) => `<tr>${r.map((c) => `<td>${formatRichText(c)}</td>`).join("")}</tr>`)
                  .join("")}</tbody>
              </table>`
            : "";

          const numHtml = b.numerical
            ? `<div class="callout num">
                ${b.numerical.given?.length ? `<div><strong>Given:</strong> ${escapeHtml(b.numerical.given.join("; "))}</div>` : ""}
                ${b.numerical.formula ? `<div><strong>Formula:</strong> <code>${escapeHtml(b.numerical.formula)}</code></div>` : ""}
                ${b.numerical.substitution ? `<div><strong>Substitution:</strong> <code>${escapeHtml(b.numerical.substitution)}</code></div>` : ""}
                ${b.numerical.working?.length ? `<div><strong>Working:</strong><ul>${b.numerical.working.map((w) => `<li><code>${escapeHtml(w)}</code></li>`).join("")}</ul></div>` : ""}
                ${b.numerical.final_answer ? `<div><strong>Final Answer:</strong> <code>${escapeHtml(b.numerical.final_answer)}</code></div>` : ""}
                ${b.numerical.verification ? `<div><strong>Verification:</strong> ${escapeHtml(b.numerical.verification)}</div>` : ""}
              </div>`
            : "";

          return `<section class="block ${b.kind === "callout" ? "callout" : ""}">
            <div class="block-head">
              <h3>${bIdx + 1}. ${escapeHtml(b.heading)}</h3>
              ${b.mark_label ? `<span class="mk">${escapeHtml(b.mark_label)}</span>` : ""}
            </div>
            ${b.content ? `<p>${formatRichText(b.content)}</p>` : ""}
            ${bulletsHtml}
            ${tableHtml}
            ${numHtml}
          </section>`;
        })
        .join("");

      const diagramsHtml = (ak.diagrams || [])
        .map(
          (d) => `<figure class="diagram">
            <div class="block-head">
              <figcaption>${escapeHtml(d.figure_number)}: ${escapeHtml(d.caption)}</figcaption>
              ${d.mark_label ? `<span class="mk">${escapeHtml(d.mark_label)}</span>` : ""}
            </div>
            <div class="svg-wrap">${d.svg}</div>
          </figure>`
        )
        .join("");

      const marksSummary = (ak.marks || [])
        .map((m) => `${escapeHtml(m.part)}: <strong class="mk">${m.marks}M</strong>`)
        .join(" &nbsp;|&nbsp; ");

      return `<article class="q-article">
        <header class="q-banner">
          <div>
            <div class="badge">${escapeHtml(ak.subject)} · Q${qIdx + 1}</div>
            <h2>${escapeHtml(item.question)}</h2>
          </div>
          <div class="total-pill">${ak.total_marks} Marks</div>
        </header>
        ${blocksHtml}
        ${diagramsHtml}
        <footer class="marks-footer">
          <div>${marksSummary}</div>
          <strong class="mk">${escapeHtml(ak.total_line || `Total = ${ak.total_marks} M`)}</strong>
        </footer>
      </article>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:wght@600;700&family=JetBrains+Mono:wght@400;600;700&family=Lora:wght@400;600&family=Outfit:wght@500;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: 15mm;
      @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: 'Outfit', sans-serif;
        font-size: 9pt;
        color: #1B2A5C;
      }
      @bottom-left {
        content: "TUTO Model Answer Key";
        font-family: 'Outfit', sans-serif;
        font-size: 9pt;
        color: #00A3A3;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: #14100f;
      font-family: 'Lora', Georgia, serif;
      font-size: 10.5pt;
      line-height: 1.55;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .q-article { margin-bottom: 18px; page-break-after: auto; }
    .q-banner {
      background: #1B2A5C;
      color: #fff;
      padding: 12px 14px;
      border-radius: 4px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 12px;
      break-inside: avoid;
    }
    .q-banner h2 {
      margin: 4px 0 0;
      font-family: 'Fraunces', Georgia, serif;
      font-size: 13pt;
      color: #fff;
    }
    .badge {
      display: inline-block;
      background: #00A3A3;
      color: #fff;
      font-family: 'Outfit', sans-serif;
      font-size: 8pt;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 3px;
      text-transform: uppercase;
    }
    .total-pill {
      background: #fff;
      color: #D00000;
      font-family: 'JetBrains Mono', monospace;
      font-weight: 700;
      font-size: 10pt;
      padding: 4px 9px;
      border-radius: 4px;
      white-space: nowrap;
    }
    .block {
      margin-bottom: 10px;
      padding-bottom: 8px;
      border-bottom: 1px solid #E2E8F0;
      break-inside: avoid;
    }
    .block-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 10px;
      margin-bottom: 4px;
    }
    h3, figcaption {
      margin: 0;
      font-family: 'Fraunces', Georgia, serif;
      font-size: 11pt;
      color: #1B2A5C;
    }
    .mk {
      color: #D00000;
      font-family: 'JetBrains Mono', monospace;
      font-weight: 700;
      font-size: 9.5pt;
      white-space: nowrap;
    }
    .callout {
      background: #E6F4FF;
      border-left: 4px solid #1B2A5C;
      border-bottom: 0;
      padding: 8px 12px;
      border-radius: 4px;
    }
    .num { font-family: 'JetBrains Mono', monospace; font-size: 9.5pt; border-left-color: #00A3A3; }
    code { font-family: 'JetBrains Mono', monospace; }
    ul { margin: 4px 0; padding-left: 18px; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 6px;
      font-size: 9.5pt;
      break-inside: avoid;
    }
    th {
      background: #1B2A5C;
      color: #fff;
      font-family: 'Outfit', sans-serif;
      text-align: left;
      padding: 6px 8px;
      border: 1px solid #1B2A5C;
    }
    td { padding: 5px 8px; border: 1px solid #CBD5E1; }
    tr:nth-child(even) td { background: #F4F9FF; }
    .diagram {
      margin: 10px 0;
      padding: 10px 12px;
      background: #F8FBFF;
      border: 1.5px solid #1B2A5C;
      border-radius: 4px;
      break-inside: avoid;
    }
    .svg-wrap svg { max-width: 100%; height: auto; display: block; margin: 6px auto 0; }
    .marks-footer {
      background: #E6F4FF;
      border-left: 4px solid #D00000;
      padding: 8px 12px;
      border-radius: 4px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: 'JetBrains Mono', monospace;
      font-size: 9pt;
      break-inside: avoid;
    }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 2000);
  };

  if (doc.fonts?.ready) {
    doc.fonts.ready.then(triggerPrint).catch(triggerPrint);
  } else {
    setTimeout(triggerPrint, 450);
  }
}
