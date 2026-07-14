(function () {
  "use strict";

  const API_BASE = window.location.origin.includes("localhost") ||
    window.location.origin.includes("127.0.0.1")
    ? "http://127.0.0.1:8000"
    : "";

  const state = {
    file: null,
    headers: [],
    rows: [],
    cleanedCsv: null,
    isCleaned: false,
    chart: null,
  };
window.addEventListener("beforeunload", () => {
    console.log("PAGE IS RELOADING");
});
  const els = {
    uploadZone: document.getElementById("uploadZone"),
    fileInput: document.getElementById("fileInput"),
    fileName: document.getElementById("fileName"),
    dashboard: document.getElementById("dashboard"),
    statusBadge: document.getElementById("statusBadge"),
    statRows: document.getElementById("statRows"),
    statColumns: document.getElementById("statColumns"),
    statDuplicates: document.getElementById("statDuplicates"),
    statMissing: document.getElementById("statMissing"),
    missingTableBody: document.getElementById("missingTableBody"),
    missingTable: document.getElementById("missingTable"),
    noMissingMsg: document.getElementById("noMissingMsg"),
    cleanBtn: document.getElementById("cleanBtn"),
    downloadBtn: document.getElementById("downloadBtn"),
    cleanNote: document.getElementById("cleanNote"),
    toast: document.getElementById("toast"),
  };

  /* ── CSV Parsing ── */

  function parseCSV(text) {
    const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
    if (!lines) throw new Error("The file is empty.");

    const rows = [];
    let current = "";
    let inQuotes = false;
    let row = [];

    for (let i = 0; i < lines.length; i++) {
      const char = lines[i];

      if (char === '"') {
        if (inQuotes && lines[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === "," && !inQuotes) {
        row.push(current);
        current = "";
      } else if (char === "\n" && !inQuotes) {
        row.push(current);
        if (row.some((cell) => cell.trim() !== "")) rows.push(row);
        row = [];
        current = "";
      } else {
        current += char;
      }
    }

    row.push(current);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);

    if (rows.length === 0) throw new Error("No data found in the CSV file.");

    const headers = rows[0].map((h) => h.trim());
    const dataRows = rows.slice(1).map((r) => {
      while (r.length < headers.length) r.push("");
      return r.slice(0, headers.length);
    });

    return { headers, rows: dataRows };
  }

  function isMissing(value) {
    const trimmed = String(value ?? "").trim();
    if (trimmed === "") return true;
    const lower = trimmed.toLowerCase();
    return lower === "na" || lower === "n/a" || lower === "null" || lower === "nan";
  }

  function rowKey(row) {
    return row.map((c) => String(c).trim()).join("\x00");
  }

  /* ── Analysis ── */

  function analyzeDataset(headers, rows) {
    const duplicateKeys = new Set();
    const seen = new Set();
    let duplicateCount = 0;

    rows.forEach((row) => {
      const key = rowKey(row);
      if (seen.has(key)) {
        duplicateCount++;
        duplicateKeys.add(key);
      } else {
        seen.add(key);
      }
    });

    const columnStats = headers.map((header, colIdx) => {
      let missing = 0;
      rows.forEach((row) => {
        if (isMissing(row[colIdx])) missing++;
      });
      return {
        column: header,
        missing,
        percentage: rows.length ? (missing / rows.length) * 100 : 0,
      };
    });

    const totalMissing = columnStats.reduce((sum, c) => sum + c.missing, 0);

    return {
      rows: rows.length,
      columns: headers.length,
      duplicates: duplicateCount,
      missingValues: totalMissing,
      columnStats,
    };
  }

  /* ── Cleaning ── */

  function cleanDataset(headers, rows) {
    const seen = new Set();
    const uniqueRows = [];

    rows.forEach((row) => {
      const key = rowKey(row);
      if (!seen.has(key)) {
        seen.add(key);
        uniqueRows.push(
          row.map((cell) => (isMissing(cell) ? "Unknown" : String(cell).trim()))
        );
      }
    });

    return { headers, rows: uniqueRows };
  }

  function toCSV(headers, rows) {
    const escape = (val) => {
      const str = String(val);
      if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
      return str;
    };
    const lines = [headers.map(escape).join(",")];
    rows.forEach((row) => lines.push(row.map(escape).join(",")));
    return lines.join("\n");
  }

  /* ── UI Updates ── */

  function setStatus(text, type) {
    els.statusBadge.className = "header__status" + (type ? ` header__status--${type}` : "");
    els.statusBadge.innerHTML = `<span class="status-dot"></span>${text}`;
  }

  function showToast(message, type) {
    els.toast.textContent = message;
    els.toast.className = "toast" + (type ? ` toast--${type}` : "");
    els.toast.hidden = false;

    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      els.toast.hidden = true;
    }, 3200);
  }

  function formatNumber(n) {
    return n.toLocaleString();
  }

  function getStatusBadge(pct) {
    if (pct === 0) return '<span class="badge badge--clean">Complete</span>';
    if (pct < 10) return '<span class="badge badge--warn">Minor gaps</span>';
    return '<span class="badge badge--alert">Needs attention</span>';
  }

  function renderStats(stats) {
    els.statRows.textContent = formatNumber(stats.rows);
    els.statColumns.textContent = formatNumber(stats.columns);
    els.statDuplicates.textContent = formatNumber(stats.duplicates);
    els.statMissing.textContent = formatNumber(stats.missingValues);
  }

  function renderMissingTable(columnStats) {
    els.missingTableBody.innerHTML = "";

    const hasMissing = columnStats.some((c) => c.missing > 0);

    els.missingTable.hidden = !hasMissing;
    els.noMissingMsg.hidden = hasMissing;

    columnStats.forEach((col) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${escapeHtml(col.column)}</td>
        <td>${formatNumber(col.missing)}</td>
        <td>${col.percentage.toFixed(1)}%</td>
        <td>${getStatusBadge(col.percentage)}</td>
      `;
      els.missingTableBody.appendChild(tr);
    });
  }

  function renderMissingChart(columnStats) {

    const canvas = document.getElementById("missingChart");

    if (!canvas) return;

    const labels = columnStats.map(col => col.column);

    const values = columnStats.map(col => col.missing);

    if (state.chart) {
        state.chart.destroy();
    }

    const ctx = canvas.getContext("2d");

    state.chart = new Chart(ctx, {
        type: "bar",

        data: {
            labels: labels,

            datasets: [{
                label: "Missing Values",
                data: values,
                borderWidth: 1
            }]
        },

        options: {
            responsive: true,

            plugins: {
                legend: {
                    display: true
                }
            },

            scales: {
                y: {
                    beginAtZero: true
                }
            }
        }
    });
}

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function resetCleanState() {
    state.cleanedCsv = null;
    state.isCleaned = false;
    els.downloadBtn.disabled = true;
    els.cleanBtn.disabled = false;
    els.cleanNote.textContent =
      'Cleaning removes duplicate rows and fills missing values with "Unknown".';
  }

  function showDashboard() {
    els.dashboard.hidden = false;
  }

  /* ── File Handling ── */

  async function handleFile(file) {
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".csv")) {
      showToast("Please upload a valid CSV file.", "error");
      return;
    }

    setStatus("Processing file…", "loading");

    try {
      const text = await file.text();
      const parsed = parseCSV(text);

      state.file = file;
      state.headers = parsed.headers;
      state.rows = parsed.rows;
      resetCleanState();

      let stats = analyzeDataset(parsed.headers, parsed.rows);

      if (API_BASE) {
        try {
          const serverStats = await uploadToServer(file);
          stats = { ...stats, ...normalizeServerStats(serverStats, stats) };
        } catch {
          /* fall back to client-side stats */
        }
      }

      renderStats(stats);
      renderMissingTable(stats.columnStats);
      renderMissingChart(stats.columnStats);
      showDashboard();

      els.uploadZone.classList.add("upload-zone--has-file");
      els.fileName.hidden = false;
      els.fileName.textContent = file.name;

      setStatus("Dataset loaded", "success");
      showToast(`Loaded "${file.name}" successfully.`, "success");
    } catch (err) {
      setStatus("Upload failed", "error");
      showToast(err.message || "Failed to read the CSV file.", "error");
    }
  }

  function normalizeServerStats(server, client) {
    return {
      rows: server.rows ?? client.rows,
      columns: server.columns ?? client.columns,
      duplicates: server.duplicates ?? client.duplicates,
      missingValues: server.missing_values ?? client.missingValues,
      columnStats: client.columnStats,
    };
  }

  async function uploadToServer(file) {
    const formData = new FormData();
    formData.append("file", file);

    const res = await fetch(`${API_BASE}/upload`, { method: "POST", body: formData });
    if (!res.ok) throw new Error("Server upload failed");
    return res.json();
  }

  /* ── Clean & Download ── */

  async function handleClean() {
    if (!state.headers.length) return;

    els.cleanBtn.classList.add("btn--loading");
    els.cleanBtn.disabled = true;
    setStatus("Cleaning dataset…", "loading");

    try {
      if (API_BASE && state.file) {
        try {
          const blob = await cleanOnServer(state.file);
          state.cleanedCsv = await blob.text();
        } catch {
          const cleaned = cleanDataset(state.headers, state.rows);
          state.cleanedCsv = toCSV(cleaned.headers, cleaned.rows);
        }
      } else {
        const cleaned = cleanDataset(state.headers, state.rows);
        state.cleanedCsv = toCSV(cleaned.headers, cleaned.rows);
      }

      state.isCleaned = true;
      els.downloadBtn.disabled = false;

      const cleanedParsed = parseCSV(state.cleanedCsv);
      const newStats = analyzeDataset(cleanedParsed.headers, cleanedParsed.rows);
      renderStats(newStats);
      renderMissingTable(newStats.columnStats);
      renderMissingChart(newStats.columnStats);
      

      setStatus("Dataset cleaned", "success");
      els.cleanNote.textContent = "Dataset cleaned successfully. Download your file below.";
      showToast("Dataset cleaned — duplicates removed and missing values filled.", "success");
    } catch (err) {
      setStatus("Clean failed", "error");
      els.cleanBtn.disabled = false;
      showToast(err.message || "Failed to clean the dataset.", "error");
    } finally {
      els.cleanBtn.classList.remove("btn--loading");
    }
  }

  async function cleanOnServer(file) {
    const formData = new FormData();
    formData.append("file", file);

    const res = await fetch(`${API_BASE}/clean`, { method: "POST", body: formData });
    if (!res.ok) throw new Error("Server clean failed");
    return res.blob();
  }

  function handleDownload() {
    if (!state.cleanedCsv) return;

    const baseName = state.file
      ? state.file.name.replace(/\.csv$/i, "")
      : "dataset";
    const filename = `cleaned_${baseName}.csv`;

    const blob = new Blob([state.cleanedCsv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast(`Downloaded "${filename}".`, "success");
  }

  /* ── Event Listeners ── */
console.log(els);
  els.uploadZone.addEventListener("click", () => els.fileInput.click());

  els.uploadZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      els.fileInput.click();
    }
  });

  els.fileInput.addEventListener("change", (e) => {
    handleFile(e.target.files[0]);
    els.fileInput.value = "";
  });

  ["dragenter", "dragover"].forEach((evt) => {
    els.uploadZone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.uploadZone.classList.add("upload-zone--dragover");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    els.uploadZone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.uploadZone.classList.remove("upload-zone--dragover");
    });
  });

  els.uploadZone.addEventListener("drop", (e) => {
    const file = e.dataTransfer.files[0];
    handleFile(file);
  });

  els.cleanBtn.addEventListener("click", handleClean);
  els.downloadBtn.addEventListener("click", handleDownload);
})();
