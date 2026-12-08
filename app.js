(() => {
  'use strict';

  const CSV_PATHS = ['./csv/enrollment.csv', './enrollment.csv'];
  const YEARS = ['2567', '2568', '2569', '2570'];
  const BACHELOR_NORMAL_LEVEL = 'ปริญญาตรี หลักสูตรปกติ';

  const YEAR_AS_OF_LABELS = {
    '2567': 'ไม่ระบุวันที่',
    '2568': '27 มิ.ย. 2568',
    '2569': '30 มิ.ย. 2569',
    '2570': '4 ธ.ค. 2569 (ยังเปิดรับอยู่)',
  };

  const state = {
    rows: [],
    faculties: [],
    levels: [],
    selectedFaculty: 'all',
    selectedLevel: 'all',
    facultyChartYear: 'all',
    programQuery: '',
    showAllPrograms: false,
    charts: {
      year: null,
      faculty: null,
      province: null,
    },
    provinces: null,
  };

  const dom = {
    facultyFilter: document.getElementById('facultyFilter'),
    levelFilter: document.getElementById('levelFilter'),
    resetFiltersBtn: document.getElementById('resetFiltersBtn'),
    activeFilters: document.getElementById('activeFilters'),
    recordSummary: document.getElementById('recordSummary'),
    statusBanner: document.getElementById('statusBanner'),

    kpiTotalStudents: document.getElementById('kpiTotalStudents'),
    kpiTotalMeta: document.getElementById('kpiTotalMeta'),
    kpiYear2569: document.getElementById('kpiYear2569'),
    kpiYear2569Meta: document.getElementById('kpiYear2569Meta'),
    kpiYear2569Delta: document.getElementById('kpiYear2569Delta'),
    kpiYoYChange: document.getElementById('kpiYoYChange'),
    kpiYoYBadge: document.getElementById('kpiYoYBadge'),
    kpiYoYMeta: document.getElementById('kpiYoYMeta'),
    kpiBachNormalShare: document.getElementById('kpiBachNormalShare'),
    kpiBachNormalMeta: document.getElementById('kpiBachNormalMeta'),

    yearCanvas: document.getElementById('yearChart'),
    yearEmpty: document.getElementById('yearChartEmpty'),
    facultyCanvas: document.getElementById('facultyChart'),
    facultyEmpty: document.getElementById('facultyChartEmpty'),
    facultyYearSwitch: document.getElementById('facultyYearSwitch'),
    facultyChartSubtitle: document.getElementById('facultyChartSubtitle'),

    programSearch: document.getElementById('programSearch'),
    toggleShowAllBtn: document.getElementById('toggleShowAllBtn'),
    programTableBody: document.getElementById('programTableBody'),
    tableSubtitle: document.getElementById('tableSubtitle'),
    tableEmptyState: document.getElementById('tableEmptyState'),
    tableScroll: document.getElementById('tableScroll'),
    provinceCanvas: document.getElementById('provinceChart'),
    provinceEmpty: document.getElementById('provinceEmpty'),

    themeToggle: document.getElementById('themeToggle'),
    themeToggleLabel: document.getElementById('themeToggleLabel'),
  };

  const fmtInt = (n) => Math.round(Number(n) || 0).toLocaleString('th-TH');
  const fmtPct = (n, signed = false) => {
    const abs = Math.abs(n).toLocaleString('th-TH', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    if (signed) {
      if (n > 0) return `+${abs}%`;
      if (n < 0) return `-${abs}%`;
      return `0.0%`;
    }
    return `${abs}%`;
  };

  function getCssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function showError(message) {
    dom.statusBanner.textContent = message;
    dom.statusBanner.hidden = false;
  }

  function hideError() {
    dom.statusBanner.hidden = true;
  }

  // Lightweight Chart.js plugin to render value labels cleanly at bar ends
  // Note: uses plain primitive options (no function callbacks in options.plugins)
  // to avoid Chart.js v4 scriptable-option resolution errors.
  const barValueLabelPlugin = {
    id: 'barValueLabel',
    afterDatasetsDraw(chart, _args, pluginOptions) {
      if (!pluginOptions || pluginOptions.enabled === false) return;

      const { ctx } = chart;
      const isHorizontal = chart.options.indexAxis === 'y';
      const meta = chart.getDatasetMeta(0);
      if (!meta || !meta.data) return;

      const values = chart.data.datasets[0]?.data || [];
      const total = pluginOptions.total || values.reduce((a, b) => a + (Number(b) || 0), 0);
      const showPercent = Boolean(pluginOptions.showPercent);

      ctx.save();
      ctx.font = '600 12px "IBM Plex Sans Thai", sans-serif';
      ctx.fillStyle = getCssVar('--chart-label') || '#141a22';

      meta.data.forEach((bar, index) => {
        const raw = values[index];
        if (raw == null || Number.isNaN(Number(raw))) return;
        const val = Number(raw);
        const text = showPercent && total > 0
          ? `${fmtInt(val)} (${fmtPct((val / total) * 100)})`
          : fmtInt(val);

        if (isHorizontal) {
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, bar.x + 8, bar.y);
        } else {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(text, bar.x, bar.y - 6);
        }
      });

      ctx.restore();
    },
  };

  Chart.register(barValueLabelPlugin);

  // Readable, theme-aware tooltip defaults shared by every chart
  function applyChartDefaults() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const tt = Chart.defaults.plugins.tooltip;
    tt.backgroundColor = isDark ? 'rgba(248, 250, 252, 0.97)' : 'rgba(17, 24, 39, 0.94)';
    tt.titleColor = isDark ? '#0f172a' : '#ffffff';
    tt.bodyColor = isDark ? '#1e293b' : '#f1f5f9';
    tt.borderColor = isDark ? 'rgba(15, 23, 42, 0.15)' : 'rgba(255, 255, 255, 0.12)';
    tt.borderWidth = 1;
    tt.padding = 12;
    tt.cornerRadius = 8;
    tt.displayColors = false;
    tt.titleFont = { family: 'IBM Plex Sans Thai', size: 13, weight: '700' };
    tt.bodyFont = { family: 'IBM Plex Sans Thai', size: 13 };
    Chart.defaults.font.family = '"IBM Plex Sans Thai", sans-serif';
  }

  const PROVINCE_CSV_PATHS = ['./csv/' + encodeURIComponent('จังหวัด_2570') + '.csv', './csv/จังหวัด_2570.csv'];

  async function loadProvinceData() {
    for (const url of PROVINCE_CSV_PATHS) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const text = (await res.text()).replace(/^\uFEFF/, '');
        const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
        const rows = parsed.data
          .map((r) => ({
            province: String(r.province || '').trim(),
            students: Number.parseInt(String(r.students || '0').trim(), 10) || 0,
          }))
          .filter((r) => r.province && r.students > 0)
          .sort((a, b) => b.students - a.students);
        if (rows.length > 0) return rows;
      } catch (_err) {
        // try next path
      }
    }
    return [];
  }

  function renderProvinceChart() {
    if (!dom.provinceCanvas) return;
    if (state.charts.province) {
      state.charts.province.destroy();
      state.charts.province = null;
    }
    const rows = state.provinces || [];
    const hasData = rows.length > 0;
    if (dom.provinceEmpty) dom.provinceEmpty.hidden = hasData || state.provinces === null;
    dom.provinceCanvas.hidden = !hasData;
    if (!hasData) return;

    const top = rows.slice(0, 10);
    const total = rows.reduce((s, r) => s + r.students, 0);
    const labels = top.map((r) => r.province);
    const values = top.map((r) => r.students);
    const maxVal = Math.max(...values, 10);
    const gridColor = getCssVar('--chart-grid');
    const tickColor = getCssVar('--chart-tick');
    const primaryBar = getCssVar('--chart-bar-2570') || getCssVar('--chart-bar-faculty');

    state.charts.province = new Chart(dom.provinceCanvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'ผู้รายงานตัว (คน)',
            data: values,
            backgroundColor: primaryBar,
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: 26,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 4, right: 96, left: 4, bottom: 4 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title(items) {
                return `จังหวัด${labels[items[0].dataIndex]}`;
              },
              label(ctx) {
                const val = ctx.parsed.x;
                const share = total > 0 ? (val / total) * 100 : 0;
                return `ผู้รายงานตัว: ${fmtInt(val)} คน (${fmtPct(share)} ของทั้งหมด)`;
              },
              afterLabel() {
                return 'ปี 2570 · ข้อมูลยังไม่ครบ (ณ 4 ธ.ค. 2569)';
              },
            },
          },
          barValueLabel: { enabled: true, showPercent: true, total },
        },
        scales: {
          x: {
            beginAtZero: true,
            suggestedMax: maxVal * 1.18,
            border: { display: false },
            grid: { color: gridColor },
            ticks: {
              color: tickColor,
              font: { family: 'IBM Plex Mono', size: 11 },
              callback: (v) => fmtInt(v),
            },
          },
          y: {
            border: { display: false },
            grid: { display: false },
            ticks: {
              color: tickColor,
              font: { family: 'IBM Plex Sans Thai', size: 12.5, weight: '500' },
            },
          },
        },
      },
    });
  }

  async function loadCsvData() {
    let lastError = null;
    for (const url of CSV_PATHS) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) {
          lastError = new Error(`HTTP ${res.status} (${url})`);
          continue;
        }
        const text = await res.text();
        return parseCsvText(text);
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error('ไม่สามารถอ่านไฟล์ enrollment.csv ได้');
  }

  function parseCsvText(csvText) {
    const cleanedText = csvText.replace(/^\uFEFF/, '');
    const parsed = Papa.parse(cleanedText, {
      header: true,
      skipEmptyLines: true,
    });

    if (parsed.errors && parsed.errors.length > 0 && parsed.data.length === 0) {
      throw new Error(parsed.errors[0].message);
    }

    return parsed.data
      .map((row) => ({
        academic_year: String(row.academic_year || '').trim(),
        as_of_date: String(row.as_of_date || '').trim(),
        faculty: String(row.faculty || '').trim(),
        level: String(row.level || '').trim(),
        session: String(row.session || '').trim(),
        program: String(row.program || '').trim(),
        students: Number.parseInt(String(row.students || '0').trim(), 10) || 0,
      }))
      .filter((r) => r.academic_year && r.faculty && r.program);
  }

  function populateFilters() {
    // Sort faculties by total enrollment descending
    const facultyTotals = new Map();
    const levelTotals = new Map();

    for (const r of state.rows) {
      facultyTotals.set(r.faculty, (facultyTotals.get(r.faculty) || 0) + r.students);
      levelTotals.set(r.level, (levelTotals.get(r.level) || 0) + r.students);
    }

    state.faculties = [...facultyTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);

    state.levels = [...levelTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);

    dom.facultyFilter.innerHTML = `<option value="all">ทุกคณะ (${state.faculties.length} คณะ)</option>`;
    for (const fac of state.faculties) {
      const opt = document.createElement('option');
      opt.value = fac;
      opt.textContent = fac;
      dom.facultyFilter.appendChild(opt);
    }

    dom.levelFilter.innerHTML = `<option value="all">ทุกระดับการศึกษา (${state.levels.length} ระดับ)</option>`;
    for (const lvl of state.levels) {
      const opt = document.createElement('option');
      opt.value = lvl;
      opt.textContent = lvl;
      dom.levelFilter.appendChild(opt);
    }
  }

  function getFilteredRows({ ignoreFaculty = false } = {}) {
    return state.rows.filter((r) => {
      if (!ignoreFaculty && state.selectedFaculty !== 'all' && r.faculty !== state.selectedFaculty) {
        return false;
      }
      if (state.selectedLevel !== 'all' && r.level !== state.selectedLevel) {
        return false;
      }
      return true;
    });
  }

  function updateActiveFiltersUI(filteredCount) {
    const hasFilter = state.selectedFaculty !== 'all' || state.selectedLevel !== 'all';
    dom.resetFiltersBtn.disabled = !hasFilter && !state.programQuery.trim();

    dom.recordSummary.textContent = `แสดง ${fmtInt(filteredCount)} / ${fmtInt(state.rows.length)} รายการ`;

    if (!hasFilter) {
      dom.activeFilters.hidden = true;
      dom.activeFilters.innerHTML = '';
      return;
    }

    dom.activeFilters.hidden = false;
    dom.activeFilters.innerHTML = '';

    if (state.selectedFaculty !== 'all') {
      dom.activeFilters.appendChild(
        createFilterChip(`คณะ: ${state.selectedFaculty}`, () => {
          state.selectedFaculty = 'all';
          dom.facultyFilter.value = 'all';
          render();
        })
      );
    }

    if (state.selectedLevel !== 'all') {
      dom.activeFilters.appendChild(
        createFilterChip(`ระดับ: ${state.selectedLevel}`, () => {
          state.selectedLevel = 'all';
          dom.levelFilter.value = 'all';
          render();
        })
      );
    }
  }

  function createFilterChip(label, onRemove) {
    const chip = document.createElement('span');
    chip.className = 'filter-chip';
    chip.textContent = label;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-label', `ลบตัวกรอง ${label}`);
    btn.textContent = '×';
    btn.addEventListener('click', onRemove);

    chip.appendChild(btn);
    return chip;
  }

  function updateKpis(filteredRows) {
    const totalStudents = filteredRows.reduce((sum, r) => sum + r.students, 0);
    const y2568 = filteredRows
      .filter((r) => r.academic_year === '2568')
      .reduce((sum, r) => sum + r.students, 0);
    const y2569 = filteredRows
      .filter((r) => r.academic_year === '2569')
      .reduce((sum, r) => sum + r.students, 0);
    const y2569NormalBach = filteredRows
      .filter((r) => r.academic_year === '2569' && r.level === BACHELOR_NORMAL_LEVEL)
      .reduce((sum, r) => sum + r.students, 0);

    // KPI 1: Total Students
    dom.kpiTotalStudents.textContent = fmtInt(totalStudents);
    const uniquePrograms = new Set(filteredRows.map((r) => r.program)).size;
    dom.kpiTotalMeta.textContent = `จาก ${fmtInt(filteredRows.length)} รายการ (${fmtInt(uniquePrograms)} สาขาวิชา)`;

    // KPI 2: 2569 Enrollment
    dom.kpiYear2569.textContent = fmtInt(y2569);
    const y2569Sessions = filteredRows.filter((r) => r.academic_year === '2569');
    const y2569NormalSess = y2569Sessions
      .filter((r) => r.session === 'ปกติ')
      .reduce((s, r) => s + r.students, 0);
    const y2569SpecialSess = y2569Sessions
      .filter((r) => r.session === 'พิเศษ')
      .reduce((s, r) => s + r.students, 0);

    // YoY delta chip for the single-year (2569) card vs prior year 2568
    if (dom.kpiYear2569Delta) {
      const delta = dom.kpiYear2569Delta;
      delta.classList.remove('up', 'down');
      if (y2568 > 0) {
        const pct = ((y2569 - y2568) / y2568) * 100;
        delta.hidden = false;
        delta.classList.add(pct >= 0 ? 'up' : 'down');
        delta.textContent = fmtPct(pct, true).replace(/^0\.0%$/, '±0.0%');
        delta.title = `เทียบกับปี 2568 (${fmtInt(y2568)} คน)`;
      } else {
        delta.hidden = true;
        delta.textContent = '';
      }
    }

    if (y2569 > 0) {
      dom.kpiYear2569Meta.textContent = `ภาคปกติ ${fmtInt(y2569NormalSess)} · พิเศษ ${fmtInt(y2569SpecialSess)} คน`;
    } else {
      dom.kpiYear2569Meta.textContent = 'ไม่มีผู้รายงานตัวปี 2569 ในเงื่อนไขนี้';
    }

    // KPI 3: YoY % Change (2569 vs 2568)
    dom.kpiYoYChange.classList.remove('is-positive', 'is-negative');
    dom.kpiYoYBadge.classList.remove('is-positive', 'is-negative', 'is-neutral');

    if (y2568 > 0) {
      const diff = y2569 - y2568;
      const pct = (diff / y2568) * 100;
      dom.kpiYoYChange.textContent = fmtPct(pct, true);

      const dirClass = diff > 0 ? 'is-positive' : diff < 0 ? 'is-negative' : 'is-neutral';
      if (diff !== 0) dom.kpiYoYChange.classList.add(dirClass);

      dom.kpiYoYBadge.hidden = false;
      dom.kpiYoYBadge.classList.add(dirClass);
      dom.kpiYoYBadge.textContent = `${diff > 0 ? '+' : ''}${fmtInt(diff)} คน`;
      dom.kpiYoYMeta.textContent = `เทียบกับปี 2568 (${fmtInt(y2568)} คน)`;
    } else if (y2569 > 0) {
      dom.kpiYoYChange.textContent = 'ใหม่ในปี 69';
      dom.kpiYoYBadge.hidden = true;
      dom.kpiYoYMeta.textContent = `ปี 2568 ไม่มีข้อมูล (ปี 2569 มี ${fmtInt(y2569)} คน)`;
    } else {
      dom.kpiYoYChange.textContent = '—';
      dom.kpiYoYBadge.hidden = true;
      dom.kpiYoYMeta.textContent = 'ไม่มีข้อมูลปี 2568–2569 ในเงื่อนไขนี้';
    }

    // KPI 4: Share of Bachelor Normal in 2569
    if (y2569 > 0) {
      const share = (y2569NormalBach / y2569) * 100;
      dom.kpiBachNormalShare.textContent = fmtPct(share, false);
      dom.kpiBachNormalMeta.textContent = `${fmtInt(y2569NormalBach)} จาก ${fmtInt(y2569)} คน ในปี 2569`;
    } else {
      dom.kpiBachNormalShare.textContent = '—';
      dom.kpiBachNormalMeta.textContent = 'ไม่มีข้อมูลปี 2569 ในเงื่อนไขนี้';
    }
  }

  function renderYearChart(filteredRows) {
    const sums = YEARS.map((yr) =>
      filteredRows
        .filter((r) => r.academic_year === yr)
        .reduce((acc, r) => acc + r.students, 0)
    );
    const total = sums.reduce((a, b) => a + b, 0);

    dom.yearEmpty.hidden = total > 0;
    if (state.charts.year) {
      state.charts.year.destroy();
      state.charts.year = null;
    }
    if (total === 0) return;

    const barMuted = getCssVar('--chart-bar-muted');
    const bar2569 = getCssVar('--chart-bar-2569');
    const bar2570 = getCssVar('--chart-bar-2570');
    const gridColor = getCssVar('--chart-grid');
    const tickColor = getCssVar('--chart-tick');

    const maxVal = Math.max(...sums, 10);

    state.charts.year = new Chart(dom.yearCanvas, {
      type: 'bar',
      data: {
        labels: YEARS.map((y) => (y === '2570' ? `ปี ${y}*` : `ปี ${y}`)),
        datasets: [
          {
            label: 'ผู้รายงานตัว (คน)',
            data: sums,
            backgroundColor: YEARS.map((y) => {
              if (y === '2569') return bar2569;
              if (y === '2570') return bar2570;
              return barMuted;
            }),
            borderRadius: 8,
            borderSkipped: false,
            maxBarThickness: 58,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: {
          padding: { top: 24, right: 8, left: 4, bottom: 0 },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            padding: 12,
            cornerRadius: 8,
            titleFont: { family: 'IBM Plex Sans Thai', size: 13, weight: '700' },
            bodyFont: { family: 'IBM Plex Sans Thai', size: 13 },
            callbacks: {
              title(items) {
                const yr = YEARS[items[0].dataIndex];
                return `ปีการศึกษา ${yr}`;
              },
              label(ctx) {
                const val = ctx.parsed.y;
                const share = total > 0 ? (val / total) * 100 : 0;
                return ` จำนวนผู้รายงานตัว: ${fmtInt(val)} คน (${fmtPct(share)})`;
              },
              afterLabel(ctx) {
                const yr = YEARS[ctx.dataIndex];
                return yr === '2570'
                  ? ` ข้อมูล ณ: ${YEAR_AS_OF_LABELS[yr]} · ข้อมูลยังไม่ครบ`
                  : ` ข้อมูล ณ: ${YEAR_AS_OF_LABELS[yr]}`;
              },
            },
          },
          barValueLabel: {
            enabled: true,
            showPercent: false,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: tickColor,
              font: { family: 'IBM Plex Sans Thai', size: 13, weight: '600' },
            },
          },
          y: {
            beginAtZero: true,
            suggestedMax: maxVal * 1.15,
            border: { display: false },
            grid: { color: gridColor },
            ticks: {
              color: tickColor,
              font: { family: 'IBM Plex Mono', size: 11 },
              callback: (v) => fmtInt(v),
            },
          },
        },
      },
    });
  }

  function renderFacultyChart() {
    // Keep all faculties visible (respecting level filter) so clicking bars works like cross-filtering,
    // while visually highlighting the selected faculty.
    const rowsForFacChart = getFilteredRows({ ignoreFaculty: true }).filter((r) =>
      state.facultyChartYear === 'all' ? true : r.academic_year === state.facultyChartYear
    );

    const totalsMap = new Map();
    for (const fac of state.faculties) {
      totalsMap.set(fac, 0);
    }
    for (const r of rowsForFacChart) {
      totalsMap.set(r.faculty, (totalsMap.get(r.faculty) || 0) + r.students);
    }

    const entries = [...totalsMap.entries()]
      .filter(([, count]) => count > 0 || state.selectedFaculty === 'all')
      .sort((a, b) => b[1] - a[1]);

    const grandTotal = entries.reduce((s, [, v]) => s + v, 0);

    const yearText =
      state.facultyChartYear === 'all'
        ? 'รวมทุกปี (2567–2570)'
        : `ปีการศึกษา ${state.facultyChartYear}`;
    dom.facultyChartSubtitle.textContent = `${yearText} · เรียงจากมากไปน้อย · คลิกแท่งเพื่อกรองคณะ`;

    dom.facultyEmpty.hidden = grandTotal > 0;
    if (state.charts.faculty) {
      state.charts.faculty.destroy();
      state.charts.faculty = null;
    }
    if (grandTotal === 0) return;

    const labels = entries.map(([name]) => name);
    const shortLabels = labels.map((name) => name.replace(/^คณะ/, ''));
    const values = entries.map(([, val]) => val);
    const maxVal = Math.max(...values, 10);

    const primaryBar = getCssVar('--chart-bar-faculty');
    const dimBar = getCssVar('--chart-bar-faculty-dim');
    const gridColor = getCssVar('--chart-grid');
    const tickColor = getCssVar('--chart-tick');

    state.charts.faculty = new Chart(dom.facultyCanvas, {
      type: 'bar',
      data: {
        labels: shortLabels,
        datasets: [
          {
            label: 'ผู้รายงานตัว (คน)',
            data: values,
            backgroundColor: labels.map((fac) => {
              if (state.selectedFaculty === 'all' || state.selectedFaculty === fac) {
                return primaryBar;
              }
              return dimBar;
            }),
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: 30,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        layout: {
          padding: { top: 4, right: 86, left: 4, bottom: 4 },
        },
        onClick(_event, elements) {
          if (!elements || elements.length === 0) return;
          const idx = elements[0].index;
          const clickedFaculty = labels[idx];
          state.selectedFaculty =
            state.selectedFaculty === clickedFaculty ? 'all' : clickedFaculty;
          dom.facultyFilter.value = state.selectedFaculty;
          render();
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            padding: 12,
            cornerRadius: 8,
            titleFont: { family: 'IBM Plex Sans Thai', size: 13, weight: '700' },
            bodyFont: { family: 'IBM Plex Sans Thai', size: 13 },
            callbacks: {
              title(items) {
                return labels[items[0].dataIndex];
              },
              label(ctx) {
                const val = ctx.parsed.x;
                const share = grandTotal > 0 ? (val / grandTotal) * 100 : 0;
                return ` ผู้รายงานตัว: ${fmtInt(val)} คน (${fmtPct(share)})`;
              },
              afterLabel() {
                return ' คลิกแท่งเพื่อกรองหรือยกเลิกการกรองคณะนี้';
              },
            },
          },
          barValueLabel: {
            enabled: true,
            showPercent: true,
            total: grandTotal,
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            suggestedMax: maxVal * 1.18,
            border: { display: false },
            grid: { color: gridColor },
            ticks: {
              color: tickColor,
              font: { family: 'IBM Plex Mono', size: 11 },
              callback: (v) => fmtInt(v),
            },
          },
          y: {
            border: { display: false },
            grid: { display: false },
            ticks: {
              color: tickColor,
              font: { family: 'IBM Plex Sans Thai', size: 12.5, weight: '500' },
            },
          },
        },
      },
    });
  }

  function renderProgramTable(filteredRows) {
    // Group by program + faculty + level so each row shows 2567..2570 cleanly
    const map = new Map();
    for (const r of filteredRows) {
      const key = `${r.program}||${r.faculty}||${r.level}`;
      if (!map.has(key)) {
        map.set(key, {
          program: r.program,
          faculty: r.faculty,
          level: r.level,
          '2567': 0,
          '2568': 0,
          '2569': 0,
          '2570': 0,
          total: 0,
        });
      }
      const item = map.get(key);
      if (item[r.academic_year] !== undefined) {
        item[r.academic_year] += r.students;
      }
      item.total += r.students;
    }

    const query = state.programQuery.trim().toLowerCase();
    let grouped = [...map.values()].sort((a, b) => b.total - a.total);
    if (query) {
      grouped = grouped.filter(
        (item) =>
          item.program.toLowerCase().includes(query) ||
          item.faculty.toLowerCase().includes(query) ||
          item.level.toLowerCase().includes(query)
      );
    }

    const LIMIT = 10;
    const isTruncated = !state.showAllPrograms && grouped.length > LIMIT;
    const visible = isTruncated ? grouped.slice(0, LIMIT) : grouped;

    dom.tableSubtitle.textContent =
      grouped.length > 0
        ? `แสดง ${fmtInt(visible.length)} จาก ${fmtInt(grouped.length)} หลักสูตร/สาขา (เรียงตามยอดรวมทุกปี)`
        : 'ไม่พบสาขาวิชาที่ตรงกับเงื่อนไข';

    if (grouped.length > LIMIT) {
      dom.toggleShowAllBtn.hidden = false;
      dom.toggleShowAllBtn.textContent = state.showAllPrograms
        ? 'แสดง 10 อันดับแรก'
        : `แสดงทั้งหมด (${fmtInt(grouped.length)})`;
    } else {
      dom.toggleShowAllBtn.hidden = true;
    }

    const isEmpty = visible.length === 0;
    if (dom.tableEmptyState) {
      dom.tableEmptyState.hidden = !isEmpty;
      dom.tableEmptyState.textContent = query
        ? `ไม่พบสาขาที่ตรงกับ “${state.programQuery.trim()}” ลองพิมพ์คำอื่น หรือกด “ล้างตัวกรอง” ดูนะ`
        : 'ไม่พบข้อมูลตามตัวกรองที่เลือก ลองเปลี่ยนคณะ/ระดับการศึกษา หรือกด “ล้างตัวกรอง”';
    }
    if (dom.tableScroll) dom.tableScroll.hidden = isEmpty;
    if (isEmpty) {
      dom.programTableBody.innerHTML = '';
      return;
    }

    const frag = document.createDocumentFragment();
    for (const row of visible) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="program-cell">${escapeHtml(row.program)}</td>
        <td class="muted-cell">${escapeHtml(row.faculty.replace(/^คณะ/, ''))}</td>
        <td class="muted-cell">${escapeHtml(row.level)}</td>
        <td class="num">${row['2567'] ? fmtInt(row['2567']) : '–'}</td>
        <td class="num">${row['2568'] ? fmtInt(row['2568']) : '–'}</td>
        <td class="num">${row['2569'] ? fmtInt(row['2569']) : '–'}</td>
        <td class="num">${row['2570'] ? fmtInt(row['2570']) : '–'}</td>
        <td class="num total-cell">${fmtInt(row.total)}</td>
      `;
      frag.appendChild(tr);
    }
    dom.programTableBody.innerHTML = '';
    dom.programTableBody.appendChild(frag);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function render() {
    const filteredRows = getFilteredRows();
    updateActiveFiltersUI(filteredRows.length);
    updateKpis(filteredRows);
    renderYearChart(filteredRows);
    renderFacultyChart();
    renderProgramTable(filteredRows);
  }

  function initTheme() {
    const saved = localStorage.getItem('ksu-dashboard-theme');
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || (prefersDark ? 'dark' : 'light');
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    dom.themeToggleLabel.textContent = theme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด';
    localStorage.setItem('ksu-dashboard-theme', theme);
  }

  function bindEvents() {
    dom.facultyFilter.addEventListener('change', (e) => {
      state.selectedFaculty = e.target.value;
      state.showAllPrograms = false;
      render();
    });

    dom.levelFilter.addEventListener('change', (e) => {
      state.selectedLevel = e.target.value;
      state.showAllPrograms = false;
      render();
    });

    dom.resetFiltersBtn.addEventListener('click', () => {
      state.selectedFaculty = 'all';
      state.selectedLevel = 'all';
      state.programQuery = '';
      state.showAllPrograms = false;
      dom.facultyFilter.value = 'all';
      dom.levelFilter.value = 'all';
      dom.programSearch.value = '';
      render();
    });

    dom.facultyYearSwitch.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      state.facultyChartYear = btn.dataset.year;
      dom.facultyYearSwitch.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('is-active', b === btn);
      });
      renderFacultyChart();
    });

    dom.programSearch.addEventListener('input', (e) => {
      state.programQuery = e.target.value;
      state.showAllPrograms = false;
      const rows = getFilteredRows();
      updateActiveFiltersUI(rows.length);
      renderProgramTable(rows);
    });

    dom.toggleShowAllBtn.addEventListener('click', () => {
      state.showAllPrograms = !state.showAllPrograms;
      renderProgramTable(getFilteredRows());
    });

    dom.themeToggle.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(current === 'dark' ? 'light' : 'dark');
      if (typeof Chart !== 'undefined') applyChartDefaults();
      if (state.rows.length > 0) {
        renderYearChart(getFilteredRows());
        renderFacultyChart();
      }
      if (typeof Chart !== 'undefined') renderProvinceChart();
    });
  }

  async function init() {
    initTheme();
    bindEvents();

    if (typeof Papa === 'undefined' || typeof Chart === 'undefined') {
      showError('ไม่สามารถโหลดไลบรารี PapaParse หรือ Chart.js จาก CDN ได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต');
      return;
    }

    applyChartDefaults();
    loadProvinceData()
      .then((rows) => {
        state.provinces = rows;
        renderProvinceChart();
      })
      .catch(() => {
        state.provinces = [];
        renderProvinceChart();
      });

    try {
      hideError();
      state.rows = await loadCsvData();
      if (state.rows.length === 0) {
        showError('ไม่พบข้อมูลในไฟล์ enrollment.csv');
        return;
      }
      populateFilters();
      render();
    } catch (err) {
      showError(
        `เกิดข้อผิดพลาดในการโหลด enrollment.csv: ${err.message} (ควรเปิดผ่าน local web server เช่น http://localhost)`
      );
      dom.recordSummary.textContent = 'โหลดข้อมูลไม่สำเร็จ';
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
