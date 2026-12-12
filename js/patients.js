async function loadPatients(page=1,search=""){
  const scrollEl = document.getElementById("patientListScroll");
  if(scrollEl) scrollEl.innerHTML=`<div class="state-msg" style="padding:2rem 1rem"><div class="icon" style="font-size:1.8rem">👤</div><p style="font-size:0.8rem">Loading…</p></div>`;
  try{
    const params=new URLSearchParams({page,limit:PATIENT_LIMIT,search});
    const res=await fetch(`${API_BASE}/api/patients?${params}`,{headers:authHeader()});
    const data=await res.json();
    allPatients=data.patients||[];patientTotal=data.total||0;patientPage=page;
    renderPatientList();
  }catch(e){
    console.error("Failed to load patients:", e);
    if(scrollEl) scrollEl.innerHTML=`<div class="state-msg" style="padding:2rem 1rem"><div class="icon">⚠️</div><p style="font-size:0.8rem">Failed to load.</p></div>`;
  }
}

// ── Patient Detail Tabs & Appointment History helpers ────────────
let viewingPatientMeta = null;   // {name, ref, phone, email} for the open patient

function switchPatientTab(tabName) {
  document.querySelectorAll(".patient-tab-btn").forEach(b => {
    const on = b.dataset.tab === tabName;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll(".patient-tab-content").forEach(c => {
    c.hidden = c.id !== `tabContent-${tabName}`;
  });
  if (tabName === "history") refreshPatientApptHistory();
}

// Arrow-key navigation between tabs
document.getElementById("patientsRight").addEventListener("keydown", e => {
  const tab = e.target.closest && e.target.closest(".patient-tab-btn");
  if (!tab || !["ArrowRight", "ArrowLeft"].includes(e.key)) return;
  const tabs = [...document.querySelectorAll(".patient-tab-btn")];
  const step = e.key === "ArrowRight" ? 1 : -1;
  const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
  next.focus();
  switchPatientTab(next.dataset.tab);
});

const apptHistoryCache = new Map();          // patient name (lowercase) -> { t, list }
const APPT_HISTORY_TTL = 5 * 60 * 1000;      // 5 minutes

async function refreshPatientApptHistory(force) {
  const el = document.getElementById("patientApptHistoryBody");
  if (!el || !viewingPatientMeta || el.dataset.loading) return;
  const meta = viewingPatientMeta;
  const key = meta.name.toLowerCase();

  if (force) apptHistoryCache.clear();       // an appointment or note changed
  const hit = apptHistoryCache.get(key);
  if (hit && Date.now() - hit.t < APPT_HISTORY_TTL) {
    el.innerHTML = renderPatientAppointmentHistory(hit.list, meta.name);   // zero network calls
    return;
  }

  el.dataset.loading = "1";
  el.innerHTML = `<div class="state-msg" style="padding:2rem 1rem"><p>Loading appointments…</p></div>`;
  try {
    const res = await fetch(`${API_BASE}/api/appointments?patient=${encodeURIComponent(meta.name)}`, { headers: authHeader() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Request failed");
    apptHistoryCache.set(key, { t: Date.now(), list: data.appointments || [] });
    if (viewingPatientMeta === meta) el.innerHTML = renderPatientAppointmentHistory(data.appointments || [], meta.name);
  } catch (e) {
    if (viewingPatientMeta === meta) el.innerHTML = `<div class="state-msg" style="padding:2rem 1rem"><p>Could not load appointments.</p>
      <p><button type="button" class="btn-ghost btn-sm" onclick="refreshPatientApptHistory(true)">Try again</button></p></div>`;
  } finally {
    delete el.dataset.loading;
  }
}

function renderPatientAppointmentHistory(list, patientName) {
  if (!list.length) {
    return `<div class="state-msg" style="padding:2rem 1rem"><div class="icon">📅</div><p>No appointments found for this patient.</p></div>`;
  }
  const qName = (patientName || "").toLowerCase().trim();
  const today = getAccraToday();
  const upcoming = list.filter(a => a.dateRaw.slice(0, 10) >= today);                         // soonest first
  const past = list.filter(a => a.dateRaw.slice(0, 10) < today).reverse();                    // most recent first
  const fmt = (d, o) => d.toLocaleDateString("en-GH", { ...o, timeZone: "Africa/Accra" });

  const item = a => {
  const d = new Date(a.dateRaw);
  const isToday = a.dateRaw.slice(0, 10) === today;
  const isPast = a.dateRaw.slice(0, 10) < today;
  const name = a.patient || a.title;
  return `<li class="ph-item${isToday ? " is-today" : ""}${isPast ? " is-past" : ""}">
    <div class="ph-date"><span class="ph-day">${fmt(d, { day: "numeric" })}</span><span class="ph-mon">${fmt(d, { month: "short", year: "numeric" })}</span></div>
    <div class="ph-body">
      <div class="ph-meta"><span>${isToday ? "Today" : fmt(d, { weekday: "long" })} · ${escHtml(a.time)}</span></div>
      <div class="ph-title">${escHtml(name)}</div>
      ${a.service ? `<div class="ph-sub">${escHtml(a.service)}</div>` : ""}
      ${a.phone ? `<div class="ph-phone"><a href="tel:${escAttr(a.phone.replace(/[^\d+]/g, ""))}">${escHtml(a.phone)}</a></div>` : ""}
    </div>
  </li>`;
};

  const group = (label, arr) => arr.length
    ? `<h4 class="ph-group">${label} <span>${arr.length}</span></h4><ol class="ph-list">${arr.map(item).join("")}</ol>` : "";
  return group("Upcoming", upcoming) + group("Past", past);
}

// Attach debounced search listener after DOM is ready
document.addEventListener("DOMContentLoaded", () => {
  const searchInput = document.getElementById("patientSearch");
  if (searchInput) {
    searchInput.addEventListener("input", debounce((e) => {
      loadPatients(1, e.target.value.trim());
    }, 300));
  }
});

function renderPatientList(){
  const search=document.getElementById("patientSearch").value.trim();
  const totalPages=Math.ceil(patientTotal/PATIENT_LIMIT);
  document.getElementById("patientCount").textContent=`${patientTotal} patient${patientTotal!==1?"s":""}`;
  if(allPatients.length===0){
    document.getElementById("patientListScroll").innerHTML=`<div class="state-msg" style="padding:2rem 1rem"><div class="icon" style="font-size:1.8rem">👤</div><p style="font-size:0.8rem">${search?"No patients found.":"No patients yet."}</p></div>`;
    document.getElementById("patientListPagination").innerHTML="";return;
  }
  let html="";
  allPatients.forEach(p=>{
    const initials=(p.name||p.reference_number||"?").split(" ").map(w=>w[0]).join("").slice(0,2).toUpperCase();
    const gCls=p.gender===0?"male":p.gender===1?"female":"";
    const isActive=viewingPatient===p.reference_number;
    html+=`<div class="pt-row${isActive?" active":""}" onclick="viewPatient('${escAttr(p.reference_number)}')">
      <div class="pt-avatar ${gCls}">${initials}</div>
      <div class="pt-row-info">
        <div class="pt-row-name">${escHtml(p.name||"No name")}</div>
        <div class="pt-row-ref">${escHtml(p.reference_number)}</div>
        <div class="pt-row-sub">${escHtml([p.phone,p.profession].filter(Boolean).join(" · ")||"-")}</div>
      </div>
    </div>`;
  });
  document.getElementById("patientListScroll").innerHTML=html;

  // pagination in left panel
  let pgHtml="";
  if(totalPages>1){
    pgHtml=`<div style="display:flex;gap:0.25rem;justify-content:center;flex-wrap:wrap">`;
    pgHtml+=`<button class="page-btn" style="padding:0.28rem 0.55rem;font-size:0.72rem" onclick="loadPatients(${patientPage-1},document.getElementById('patientSearch').value)" ${patientPage===1?"disabled":""}>←</button>`;
    for(let i=1;i<=totalPages;i++){
      if(i===1||i===totalPages||Math.abs(i-patientPage)<=1)pgHtml+=`<button class="page-btn${i===patientPage?" active":""}" style="padding:0.28rem 0.55rem;font-size:0.72rem" onclick="loadPatients(${i},document.getElementById('patientSearch').value)">${i}</button>`;
      else if(Math.abs(i-patientPage)===2)pgHtml+=`<span class="page-ellipsis" style="font-size:0.72rem">…</span>`;
    }
    pgHtml+=`<button class="page-btn" style="padding:0.28rem 0.55rem;font-size:0.72rem" onclick="loadPatients(${patientPage+1},document.getElementById('patientSearch').value)" ${patientPage===totalPages?"disabled":""}>→</button></div>`;
  }
  document.getElementById("patientListPagination").innerHTML=pgHtml;
}

const PT_BACK_BTN = `<button type="button" class="pt-back" onclick="setPatientsMobileView('list')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Patients</button>`;

// Phones: the patient list and the patient detail are two separate screens
function setPatientsMobileView(view) {
  const split = document.querySelector(".patients-split");
  if (split) split.classList.toggle("show-detail", view === "detail");
  if (view === "detail") { const r = document.getElementById("patientsRight"); if (r) r.scrollTop = 0; }
}
// ── View patient (right pane) ──────────────────────────────────
async function viewPatient(ref){
  viewingPatient=ref;
  setPatientsMobileView("detail");
  document.querySelectorAll(".pt-row").forEach(r=>{
    r.classList.toggle("active",(r.getAttribute("onclick")||"").includes(`'${escAttr(ref)}'`));
  });
  const rp=document.getElementById("patientsRight");
  rp.innerHTML=`<div class="detail-pane">${PT_BACK_BTN}<div class="state-msg" style="padding:2rem 1rem"><p>Loading…</p></div></div>`;
  try{
    const params=new URLSearchParams({ref});
    const opts={headers:authHeader()};
    const [pRes,iRes]=await Promise.all([fetch(`${API_BASE}/api/patients?${params}`,opts),fetch(`${API_BASE}/api/invoices?${params}`,opts)]);
    const pData=await pRes.json();const iData=await iRes.json();
    const p=pData.patient;
    viewingPatientMeta={name:p.name||"",ref:p.reference_number,phone:p.phone||"",email:p.email||""};

    const f=(lbl,val,link)=>{
      const txt=escHtml(val||"-");
      const href=!val||!link?"":link==="tel"?"tel:"+escAttr(String(val).replace(/[^\d+]/g,"")):"mailto:"+escAttr(val);
      return `<div class="info-item"><span class="info-item-label">${lbl}</span><span class="info-item-value${!val?" empty":""}">${href?`<a href="${href}">${txt}</a>`:txt}</span></div>`;
    };
    const facts=[genderLabel(p.gender),ageCatLabel(p.age_category),p.phone].filter(Boolean).map(x=>`<span>${escHtml(x)}</span>`).join("");

    rp.innerHTML=`
    <div class="detail-pane">
      ${PT_BACK_BTN}
      <div class="detail-pane-header">
        <div>
          <div class="detail-pane-name">${escHtml(p.name||p.reference_number)}</div>
          <div class="detail-pane-ref">${escHtml(p.reference_number)}</div>
          ${facts?`<div class="pt-facts">${facts}</div>`:""}
        </div>
        <div class="detail-pane-actions">
          <button class="btn-primary" onclick="openInvoiceModal('${escAttr(ref)}','${escAttr(p.name||ref)}','${escAttr(ref)}')">+ Invoice</button>
          <button class="btn-ghost" onclick="openEditPatientPane(null,'${escAttr(ref)}')">Edit</button>
          <button class="btn-ghost btn-danger" onclick="deletePatient('${escAttr(ref)}','${escAttr(p.name||ref)}')">Delete</button>
        </div>
      </div>

      <div class="patient-tabs-nav" role="tablist" aria-label="Patient sections">
        <button type="button" role="tab" class="patient-tab-btn active" id="tabBtn-details" data-tab="details" aria-selected="true" aria-controls="tabContent-details" onclick="switchPatientTab('details')">Details</button>
        <button type="button" role="tab" class="patient-tab-btn" id="tabBtn-history" data-tab="history" aria-selected="false" tabindex="-1" aria-controls="tabContent-history" onclick="switchPatientTab('history')">Appointment History</button>
        <button type="button" role="tab" class="patient-tab-btn" id="tabBtn-invoices" data-tab="invoices" aria-selected="false" tabindex="-1" aria-controls="tabContent-invoices" onclick="switchPatientTab('invoices')">Invoices</button>
      </div>

      <div class="patient-tab-content" id="tabContent-details" role="tabpanel" aria-labelledby="tabBtn-details">
        <div class="info-card">
          <div class="info-card-header"><span class="info-card-title">Basic Information</span></div>
          <div class="info-card-body"><div class="info-grid">
            ${f("Reference",p.reference_number)}${f("Gender",genderLabel(p.gender))}${f("Age Category",ageCatLabel(p.age_category))}
            ${f("Date of Birth",dateLabel(p.birthdate))}${f("Phone",p.phone,"tel")}${f("WhatsApp",p.whatsapp,"tel")}
            ${f("Email",p.email,"mailto")}${f("City",p.city)}${f("Company",p.company)}${f("Profession",p.profession)}
          </div></div>
        </div>
        <div class="info-card">
          <div class="info-card-header"><span class="info-card-title">Emergency Contact</span></div>
          <div class="info-card-body"><div class="info-grid">${f("Name",p.emergency_contact_name)}${f("Relationship",p.emergency_contact_relation)}${f("Phone",p.emergency_contact_phone,"tel")}</div></div>
        </div>
        <div class="info-card">
          <div class="info-card-header"><span class="info-card-title">Medical Notes</span></div>
          <div class="info-card-body">
            <div class="info-grid">${f("Allergies",p.allergies)}</div>
            ${p.notes?`<div class="info-notes-box">${escHtml(p.notes)}</div>`:""}
          </div>
        </div>
      </div>

      <div class="patient-tab-content" id="tabContent-history" role="tabpanel" aria-labelledby="tabBtn-history" hidden>
        <div class="info-card">
          <div class="info-card-header">
            <span class="info-card-title">Appointments</span>
            <button type="button" class="btn-primary btn-sm" onclick="openNewApptModal(viewingPatientMeta)">+ Create Appt</button>
          </div>
          <div class="info-card-body" id="patientApptHistoryBody"></div>
        </div>
      </div>

      <div class="patient-tab-content" id="tabContent-invoices" role="tabpanel" aria-labelledby="tabBtn-invoices" hidden>
        <div class="info-card">
          <div class="info-card-header">
            <span class="info-card-title">Invoices</span>
            <button class="btn-primary btn-sm" onclick="openInvoiceModal('${escAttr(ref)}','${escAttr(p.name||ref)}','${escAttr(ref)}')">+ New Invoice</button>
          </div>
          <div id="invoiceList">${renderInvoiceList(iData.invoices||[],iData.total||0,iData.unpaid||0)}</div>
        </div>
      </div>
    </div>`;
  }catch(err){
    rp.innerHTML=`<div class="detail-pane">${PT_BACK_BTN}<div class="state-msg" style="padding:2rem 1rem"><div class="icon">⚠️</div><p>Could not load patient details. Please try again.</p></div></div>`;
  }
}

// ── Edit patient pane ──────────────────────────────────────────
async function openEditPatientPane(patient,refOverride){
  setPatientsMobileView("detail");
  let p=patient;
  if(!p&&refOverride){
    try{
      const params=new URLSearchParams({ref:refOverride});
      const res=await fetch(`${API_BASE}/api/patients?${params}`,{headers:authHeader()});
      const data=await res.json();p=data.patient;
    }catch{showToast("Could not load patient",true);return;}
  }
  editingPatient=p?p.reference_number:null;
  const rp=document.getElementById("patientsRight");

  // new patients get their reference assigned by the server on save
  const refVal = p ? p.reference_number : "";

  rp.innerHTML=`
  <div class="edit-pane">
    <div class="edit-pane-header">
      ${viewingPatient?`<button class="btn-ghost btn-sm" onclick="viewPatient('${escAttr(viewingPatient||editingPatient||"")}')">← Cancel</button>`:PT_BACK_BTN}
      <div class="edit-pane-title">${p?"Edit Patient":"New Patient"}</div>
    </div>
    <div class="form-error" id="patientFormError"></div>

    <div class="form-card">
      <div class="form-section-label">Basic Information</div>
      <div class="form-field"><label>Full Name *</label><input type="text" id="pName" value="${escAttr(p?.name||"")}" placeholder="e.g. Kofi Mensah"></div>
      <div class="form-row">
        <div class="form-field"><label>Reference Number</label><input type="text" id="pRef" value="${escAttr(refVal)}" placeholder="Assigned on save" readonly></div>
        <div class="form-field"><label>Gender</label><select id="pGender"><option value="">- Select -</option><option value="0"${p?.gender===0?" selected":""}>Male</option><option value="1"${p?.gender===1?" selected":""}>Female</option></select></div>
      </div>
      <div class="form-row">
        <div class="form-field"><label>Phone Number</label><input type="tel" id="pPhone" value="${escAttr(p?.phone||"")}" placeholder="e.g. 0244 123 456"></div>
        <div class="form-field"><label>WhatsApp Number</label><input type="tel" id="pWhatsapp" value="${escAttr(p?.whatsapp||"")}" placeholder="e.g. 0244 123 456"></div>
      </div>
      <div class="form-row">
        <div class="form-field"><label>Email Address</label><input type="email" id="pEmail" value="${escAttr(p?.email||"")}" placeholder="kofi@example.com"></div>
        <div class="form-field"><label>Date of Birth</label><input type="date" id="pBirthdate" value="${escAttr(p?.birthdate||"")}"></div>
      </div>
      <div class="form-row">
        <div class="form-field"><label>Age Category</label><select id="pAgeCategory"><option value="">- Select -</option><option value="0"${p?.age_category===0?" selected":""}>Child</option><option value="1"${p?.age_category===1?" selected":""}>Teenager</option><option value="2"${p?.age_category===2?" selected":""}>Adult</option><option value="3"${p?.age_category===3?" selected":""}>Senior</option></select></div>
        <div class="form-field"><label>City</label><input type="text" id="pCity" value="${escAttr(p?.city||"")}" placeholder="e.g. Accra"></div>
      </div>
      <div class="form-row">
        <div class="form-field"><label>Company</label><input type="text" id="pCompany" value="${escAttr(p?.company||"")}" placeholder="e.g. Ghana Revenue Authority"></div>
        <div class="form-field"><label>Profession</label><input type="text" id="pProfession" value="${escAttr(p?.profession||"")}" placeholder="e.g. Teacher"></div>
      </div>
    </div>

    <div class="form-card">
      <div class="form-section-label">Emergency Contact</div>
      <div class="form-row">
        <div class="form-field"><label>Contact Name</label><input type="text" id="pEmergencyName" value="${escAttr(p?.emergency_contact_name||"")}" placeholder="e.g. Ama Mensah"></div>
        <div class="form-field"><label>Relationship</label><input type="text" id="pEmergencyRelation" value="${escAttr(p?.emergency_contact_relation||"")}" placeholder="e.g. Spouse"></div>
      </div>
      <div class="form-field"><label>Contact Phone</label><input type="tel" id="pEmergencyPhone" value="${escAttr(p?.emergency_contact_phone||"")}" placeholder="e.g. 0244 987 654"></div>
    </div>

    <div class="form-card">
      <div class="form-section-label">Medical Notes</div>
      <div class="form-field"><label>Allergies</label><input type="text" id="pAllergies" value="${escAttr(p?.allergies||"")}" placeholder="e.g. Penicillin, Latex"></div>
      <div class="form-field"><label>Notes / Medical History</label><textarea id="pNotes" placeholder="Any relevant medical history…">${escHtml(p?.notes||"")}</textarea></div>
    </div>

    <div class="form-actions">
      <button class="btn-primary" id="submitPatient" style="padding:0.75rem 2rem;border-radius:100px;font-size:0.88rem">Save Patient</button>
      ${viewingPatient?`<button class="btn-ghost" onclick="viewPatient('${escAttr(viewingPatient)}')">Cancel</button>`:""}
    </div>
  </div>`;

  document.getElementById("submitPatient").addEventListener("click",submitPatientForm);
}

document.getElementById("newPatientBtn").addEventListener("click",()=>{viewingPatient=null;setPatientsMobileView("list");openEditPatientPane(null,null);});

// ── Delete patient ────────────────────────────────────────────────────────────
async function deletePatient(ref, name) {
  if (!confirm(`Permanently delete patient ${name} (${ref})?\n\nAll invoices will also be deleted.\nThis cannot be undone.`)) return;
  try {
    const res = await fetch(`${API_BASE}/api/patients`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify({ reference_number: ref }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast("✅ Patient deleted");
      // Clear detail pane and reload list
      document.getElementById("patientsRight").innerHTML = `<div class="right-empty"><div class="empty-icon">👤</div><h3>Select a patient</h3><p>Choose a patient from the list to view their details.</p></div>`;
      viewingPatient = null;
      loadPatients(patientPage, document.getElementById("patientSearch").value.trim());
    } else {
      showToast(data.error || "Failed to delete patient", true);
    }
  } catch {
    showToast("Network error deleting patient", true);
  }
}

async function submitPatientForm(){
  const ref=editingPatient||"";
  const errEl=document.getElementById("patientFormError");
  errEl.style.display="none";
  const btn=document.getElementById("submitPatient");btn.disabled=true;btn.textContent="Saving…";
  document.querySelectorAll("#patientsRight input[type='text'],#patientsRight input[type='email']").forEach(el=>{el.value=el.value.toUpperCase();});
  const body={
    reference_number:ref,
    name:document.getElementById("pName").value.trim()||null,
    gender:document.getElementById("pGender").value!==""?parseInt(document.getElementById("pGender").value):null,
    phone:document.getElementById("pPhone").value.trim()||null,
    whatsapp:document.getElementById("pWhatsapp").value.trim()||null,
    email:document.getElementById("pEmail").value.trim()||null,
    birthdate:document.getElementById("pBirthdate").value||null,
    age_category:document.getElementById("pAgeCategory").value!==""?parseInt(document.getElementById("pAgeCategory").value):null,
    city:document.getElementById("pCity").value.trim()||null,
    company:document.getElementById("pCompany").value.trim()||null,
    profession:document.getElementById("pProfession").value.trim()||null,
    emergency_contact_name:document.getElementById("pEmergencyName").value.trim()||null,
    emergency_contact_relation:document.getElementById("pEmergencyRelation").value.trim()||null,
    emergency_contact_phone:document.getElementById("pEmergencyPhone").value.trim()||null,
    allergies:document.getElementById("pAllergies").value.trim()||null,
    notes:document.getElementById("pNotes").value.trim()||null,
  };
  try{
    const res=await fetch(`${API_BASE}/api/patients`,{method:editingPatient?"PUT":"POST",headers:{"Content-Type":"application/json",...authHeader()},body:JSON.stringify(body)});
    const data=await res.json();
    if(res.ok){
      showToast(editingPatient?"✅ Patient updated":"✅ Patient added: "+data.patient.reference_number);
      loadPatients(patientPage,document.getElementById("patientSearch").value);
      const savedRef=editingPatient||data.patient.reference_number;
      viewingPatient=savedRef;viewPatient(savedRef);
    }else{errEl.textContent=data.error||"Failed.";errEl.style.display="block";}
  }catch{errEl.textContent="Network error.";errEl.style.display="block";}
  if(document.getElementById("submitPatient")){document.getElementById("submitPatient").disabled=false;document.getElementById("submitPatient").textContent="Save Patient";}
}

// ── Patient search & refresh ──
let ptSearchTimer;
document.getElementById("patientSearch").addEventListener("input",()=>{
  clearTimeout(ptSearchTimer);ptSearchTimer=setTimeout(()=>loadPatients(1,document.getElementById("patientSearch").value.trim()),400);
});

document.getElementById("refreshPatientsBtn").addEventListener("click",()=>loadPatients(patientPage,document.getElementById("patientSearch").value.trim()));
