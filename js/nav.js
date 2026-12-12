// ═══════════════════════════════════════════════════════════════
//  PAGE NAV
// ═══════════════════════════════════════════════════════════════
const PAGE_TITLES = { appointments:"Appointments", patients:"Patients", acts:"Acts", reminders:"Reminders", reports:"Reports" };

function showPage(pageId){
  document.querySelectorAll(".page").forEach(p=>p.classList.remove("active"));
  document.getElementById("page-"+pageId)?.classList.add("active");
  const navKey=pageId.startsWith("patient")?"patients":pageId;
  document.querySelectorAll(".nav-link,.tabbar-link").forEach(b=>{
    const on=b.dataset.page===navKey;
    b.classList.toggle("active",on);
    if(on)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
  });
  const t=document.getElementById("navPageTitle");
  if(t)t.textContent=PAGE_TITLES[navKey]||"";
  window.scrollTo({top:0});
}
document.querySelectorAll("[data-page]").forEach(btn=>{
  btn.addEventListener("click",()=>{
    const p=btn.dataset.page;showPage(p);
    if(p==="patients"){loadPatients();setPatientsMobileView("list");}   // tapping the tab returns to the list
  });
});

document.addEventListener("keydown",e=>{if(e.key==="Escape"){document.getElementById("newApptModal").classList.remove("open");document.getElementById("invoiceModal").classList.remove("open");}});

// ── Sidebar (desktop): logo toggles, state remembered ──
document.addEventListener("DOMContentLoaded", () => {
  const brand = document.getElementById("navBrandToggle");
  const DESKTOP = window.matchMedia("(min-width: 861px)");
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
      if (!DESKTOP.matches) return;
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
    const MOBILE = window.matchMedia("(max-width: 860px)");
    const clear = () => { if (MOBILE.matches) patLeft.classList.remove("collapsed"); };
    MOBILE.addEventListener("change", clear); clear();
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