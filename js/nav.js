// ═══════════════════════════════════════════════════════════════
//  PAGE NAV, MOBILE DRAWER, PATIENTS SPLIT
// ═══════════════════════════════════════════════════════════════
const PAGE_TITLES = { appointments:"Appointments", patients:"Patients", acts:"Acts", reminders:"Reminders", reports:"Reports" };
const MOBILE_MQ = window.matchMedia("(max-width: 860px)");

function showPage(pageId){
  document.querySelectorAll(".page").forEach(p=>p.classList.remove("active"));
  document.getElementById("page-"+pageId)?.classList.add("active");
  const navKey=pageId.startsWith("patient")?"patients":pageId;
  document.querySelectorAll(".nav-link").forEach(b=>{
    const on=b.dataset.page===navKey;
    b.classList.toggle("active",on);
    if(on)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
  });
  const t=document.getElementById("navPageTitle");
  if(t)t.textContent=PAGE_TITLES[navKey]||"";
  window.scrollTo({top:0});
}

// ── Mobile drawer ──
const hamburgerBtn = document.getElementById("hamburger");
function setDrawer(open){
  document.body.classList.toggle("drawer-open", open);
  if(!hamburgerBtn) return;
  hamburgerBtn.setAttribute("aria-expanded", String(open));
  hamburgerBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
}
hamburgerBtn?.addEventListener("click", () => setDrawer(!document.body.classList.contains("drawer-open")));
document.getElementById("drawerOverlay")?.addEventListener("click", () => setDrawer(false));
MOBILE_MQ.addEventListener("change", e => { if(!e.matches) setDrawer(false); });

document.querySelectorAll("[data-page]").forEach(btn=>{
  btn.addEventListener("click",()=>{
    const p=btn.dataset.page;
    showPage(p);setDrawer(false);
    if(p==="patients"){loadPatients();setPatientsMobileView("list");}
  });
});
document.getElementById("logoutBtn")?.addEventListener("click", () => setDrawer(false));

document.addEventListener("keydown",e=>{
  if(e.key!=="Escape")return;
  document.getElementById("newApptModal").classList.remove("open");
  document.getElementById("invoiceModal").classList.remove("open");
  setDrawer(false);
});

// ── Patients split (phones): drag the grip all the way up or down ──
const splitEl = document.querySelector(".patients-split");
const splitLeft = document.getElementById("patientsLeft");
const splitHandle = document.getElementById("splitDragHandle");
const SPLIT_SNAPS = { list: 0.62, detail: 0.3 };
const SPLIT_EDGE_PX = 70;                       // release this close to an edge → snap flush

function setSplit(p){
  p = Math.max(0, Math.min(1, p));
  splitEl.style.setProperty("--split", p.toFixed(4));
  splitHandle.setAttribute("aria-valuenow", String(Math.round(p * 100)));
}
window.snapPatientsSplit = name => { if (MOBILE_MQ.matches && splitEl) setSplit(SPLIT_SNAPS[name] ?? 0.6); };

if (splitEl && splitLeft && splitHandle) {
  let startY = 0, startP = 0, usable = 1;
  const usableHeight = () => Math.max(1, splitEl.clientHeight - splitHandle.offsetHeight);

  splitHandle.addEventListener("pointerdown", e => {
    if (!MOBILE_MQ.matches) return;
    usable = usableHeight();
    startY = e.clientY;
    startP = splitLeft.getBoundingClientRect().height / usable;
    splitHandle.setPointerCapture(e.pointerId);
    splitEl.classList.add("dragging");
    splitHandle.classList.add("is-dragging");
    e.preventDefault();
  });
  splitHandle.addEventListener("pointermove", e => {
    if (!splitHandle.hasPointerCapture(e.pointerId)) return;
    setSplit(startP + (e.clientY - startY) / usable);
  });
  const endDrag = e => {
    if (!splitHandle.hasPointerCapture(e.pointerId)) return;
    splitHandle.releasePointerCapture(e.pointerId);
    splitEl.classList.remove("dragging");
    splitHandle.classList.remove("is-dragging");
    const h = splitLeft.getBoundingClientRect().height, u = usableHeight();
    if (h < SPLIT_EDGE_PX) setSplit(0);
    else if (u - h < SPLIT_EDGE_PX) setSplit(1);
  };
  splitHandle.addEventListener("pointerup", endDrag);
  splitHandle.addEventListener("pointercancel", endDrag);

  splitHandle.addEventListener("keydown", e => {            // keyboard: ↑ ↓ Home End
    const cur = splitLeft.getBoundingClientRect().height / usableHeight();
    if (e.key === "ArrowUp") setSplit(cur - 0.08);
    else if (e.key === "ArrowDown") setSplit(cur + 0.08);
    else if (e.key === "Home") setSplit(0);
    else if (e.key === "End") setSplit(1);
    else return;
    e.preventDefault();
  });
}

// ── Desktop sidebar: logo toggles, state remembered ──
document.addEventListener("DOMContentLoaded", () => {
  const brand = document.getElementById("navBrandToggle");
  if (brand) {
    const apply = (collapsed) => {
      document.body.classList.toggle("sidebar-collapsed", collapsed);
      brand.setAttribute("aria-expanded", String(!collapsed));
      const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
      brand.setAttribute("aria-label", label);
      brand.title = label;
    };
    apply(localStorage.getItem("rdSidebarCollapsed") === "1");
    brand.addEventListener("click", () => {
      if (MOBILE_MQ.matches) return;
      const next = !document.body.classList.contains("sidebar-collapsed");
      apply(next);
      localStorage.setItem("rdSidebarCollapsed", next ? "1" : "0");
    });
  }

  const patToggle = document.getElementById("patientsToggleBtn");
  const patLeft = document.getElementById("patientsLeft");
  if (patToggle && patLeft) {
    patToggle.addEventListener("click", () => {
      patLeft.classList.toggle("collapsed");
      patToggle.title = patLeft.classList.contains("collapsed") ? "Expand Patient List" : "Collapse Patient List";
    });
    const clear = () => { if (MOBILE_MQ.matches) patLeft.classList.remove("collapsed"); };
    MOBILE_MQ.addEventListener("change", clear); clear();
  }
});

// ── Remember the active page across reloads ──
if (typeof showPage === "function" && !window.originalShowPagePersistence) {
  window.originalShowPagePersistence = showPage;
  window.showPage = function(pageId) {
    window.originalShowPagePersistence(pageId);
    localStorage.setItem("rdActivePage", pageId);
  };
}
document.addEventListener("DOMContentLoaded", () => {
  const savedPage = localStorage.getItem("rdActivePage");
  if (savedPage && document.getElementById("page-" + savedPage)) {
    setTimeout(() => {
      showPage(savedPage);
      if (savedPage === "patients" && typeof loadPatients === "function") loadPatients();
      else if (savedPage === "acts" && typeof renderActsList === "function") renderActsList();
    }, 50);
  }
});