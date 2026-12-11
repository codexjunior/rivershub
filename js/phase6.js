// ═══════════════════════════════════════════════════════════════
//  PHASE 6 UI ENHANCEMENTS: Autocomplete, Tabs, Collapsibles, Active Page Persistence
// ═══════════════════════════════════════════════════════════════

// 1. Sidebar & Patient List Collapse Handlers
document.addEventListener("DOMContentLoaded", () => {
  const sidebarBtn = document.getElementById("sidebarCollapseBtn");
  if (sidebarBtn) {
    sidebarBtn.addEventListener("click", () => {
      document.body.classList.toggle("sidebar-collapsed");
      const isCollapsed = document.body.classList.contains("sidebar-collapsed");
      sidebarBtn.title = isCollapsed ? "Expand Sidebar" : "Collapse Sidebar";
    });
  }

  const patToggle = document.getElementById("patientsToggleBtn");
  const patLeft = document.getElementById("patientsLeft");
  if (patToggle && patLeft) {
    patToggle.addEventListener("click", () => {
      patLeft.classList.toggle("collapsed");
      patToggle.title = patLeft.classList.contains("collapsed") ? "Expand Patient List" : "Collapse Patient List";
    });
  }

  // 2. Patient Name Autocomplete in New Appointment Modal
  const apptNameInput = document.getElementById("apptName");
  if (apptNameInput) {
    let dropdown = document.createElement("div");
    dropdown.className = "patient-autocomplete-dropdown";
    dropdown.style.display = "none";
    apptNameInput.parentNode.style.position = "relative";
    apptNameInput.parentNode.appendChild(dropdown);

    apptNameInput.addEventListener("input", debounce(async (e) => {
      const q = e.target.value.trim().toLowerCase();
      if (q.length < 1) {
        dropdown.style.display = "none";
        return;
      }
      try {
        const res = await fetch(`${API_BASE}/api/patients?search=${encodeURIComponent(q)}&limit=8`, { headers: authHeader() });
        const data = await res.json();
        const matches = data.patients || [];
        if (matches.length === 0) {
          dropdown.style.display = "none";
          return;
        }
        dropdown.innerHTML = matches.map(p => `
          <div class="patient-auto-item" data-name="${escAttr(p.name)}" data-phone="${escAttr(p.phone||'')}" data-email="${escAttr(p.email||'')}">
            <div class="patient-auto-name">${escHtml(p.name)} (${escHtml(p.reference_number)})</div>
            <div class="patient-auto-sub">${escHtml([p.phone, p.email].filter(Boolean).join(" · ") || "No contact info")}</div>
          </div>
        `).join("");
        dropdown.style.display = "block";
      } catch {
        dropdown.style.display = "none";
      }
    }, 250));

    dropdown.addEventListener("click", (e) => {
      const item = e.target.closest(".patient-auto-item");
      if (!item) return;
      apptNameInput.value = item.dataset.name;
      const phoneInput = document.getElementById("apptPhone");
      const emailInput = document.getElementById("apptEmail");
      if (phoneInput && item.dataset.phone) phoneInput.value = item.dataset.phone;
      if (emailInput && item.dataset.email) emailInput.value = item.dataset.email;
      dropdown.style.display = "none";
    });

    document.addEventListener("click", (e) => {
      if (!apptNameInput.contains(e.target) && !dropdown.contains(e.target)) {
        dropdown.style.display = "none";
      }
    });
  }
});

// 3. Patient Detail Tabs (Details, Appointment History, Invoices)
function switchPatientTab(tabName) {
  document.querySelectorAll(".patient-tab-btn").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".patient-tab-content").forEach(c => c.style.display = "none");

  const btn = document.getElementById(`tabBtn-${tabName}`);
  const content = document.getElementById(`tabContent-${tabName}`);
  if (btn) btn.classList.add("active");
  if (content) content.style.display = "block";
}

// Render Appointment History for a Patient (sourced from calendar `allAppointments`)
function renderPatientAppointmentHistory(patientName, patientRef) {
  const qName = (patientName || "").toLowerCase().trim();
  const qRef = (patientRef || "").toLowerCase().trim();

  const matched = allAppointments.filter(a => {
    const t = (a.title || "").toLowerCase();
    const p = (a.patient || "").toLowerCase();
    return (qName && (t.includes(qName) || p.includes(qName))) || (qRef && (t.includes(qRef) || p.includes(qRef)));
  });

  if (matched.length === 0) {
    return `<div class="state-msg" style="padding:2rem"><div class="icon">📅</div><p style="font-size:0.85rem">No appointments found for this patient in calendar cache.</p></div>`;
  }

  let html = `<div style="display:flex;flex-direction:column;gap:0.75rem">`;
  matched.forEach(a => {
    const isToday = a.dateRaw.startsWith(getAccraToday());
    html += `<div class="appt-card" style="margin:0">
      <div class="appt-top">
        <span class="appt-time${isToday?" today-time":""}">${escHtml(a.date)} at ${escHtml(a.time)}</span>
        <div><div class="appt-title">${escHtml(a.title)}</div>${a.isWebBooking?`<span class="source-badge web">Website</span>`:`<span class="source-badge manual">Manual</span>`}</div>
      </div>
      ${a.service?`<div style="font-size:0.82rem;color:var(--teal-ink);font-weight:600">Service: ${escHtml(a.service)}</div>`:""}
      ${a.notes?`<div class="appt-notes">${escHtml(a.notes)}</div>`:""}
    </div>`;
  });
  html += `</div>`;
  return html;
}

// 4. Remember Active Page Across Page Refreshes
if (!window.originalShowPagePersistence) {
  window.originalShowPagePersistence = window.showPage;
  window.showPage = function(pageId) {
    window.originalShowPagePersistence(pageId);
    localStorage.setItem("rdActivePage", pageId);
  };
}

// Restore active page upon successful login / boot
document.addEventListener("DOMContentLoaded", () => {
  const savedPage = localStorage.getItem("rdActivePage");
  if (savedPage && document.getElementById("page-" + savedPage)) {
    // Override default renderAll if restoring non-appointment page
    setTimeout(() => {
      showPage(savedPage);
      if (savedPage === "patients") loadPatients();
      else if (savedPage === "acts" && typeof renderActsList === "function") renderActsList();
    }, 50);
  }
});
