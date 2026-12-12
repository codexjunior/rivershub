// ═══════════════════════════════════════════════════════════════
//  MEDICAL ACTS - loaded from database on login
// ═══════════════════════════════════════════════════════════════
let ACT_PRICES = {};   // name → price, populated after login
let ACTS       = [];   // sorted names array, populated after login

async function loadMedicalActs(){
  try{
    const res=await fetch(`${API_BASE}/api/acts`,{headers:authHeader()});
    const data=await res.json();
    ACT_PRICES={};
    (data.acts||[]).forEach(a=>{ACT_PRICES[a.name]=parseFloat(a.price)||0;});
    ACTS=Object.keys(ACT_PRICES).sort();
    // Populate datalist for appointment service search
    const dl = document.getElementById("actsDatalist");
    if(dl){
      dl.innerHTML = ACTS.map(a=>`<option value="${escHtml(a)}">`).join("");
    }
  }catch(e){
    console.error("Could not load medical acts",e);
  }
}

// ═══════════════════════════════════════════════════════════════
//  MEDICAL ACTS MANAGER
// ═══════════════════════════════════════════════════════════════

async function saveNewAct(){
  const name=(document.getElementById("newActName").value||"").trim().toUpperCase();
  const price=parseFloat(document.getElementById("newActPrice").value)||0;
  const reviewMonthsVal=document.getElementById("newActRecall")?.value;
  const reviewMonths=reviewMonthsVal?parseInt(reviewMonthsVal):null;
  if(!name){showToast("Please enter a procedure name",true);return;}
  try{
    const res=await fetch(`${API_BASE}/api/acts`,{method:"POST",headers:{"Content-Type":"application/json",...authHeader()},body:JSON.stringify({name,price,review_months:reviewMonths})});
    const data=await res.json();
    if(res.ok){
      showToast("✅ Act added");
      document.getElementById("newActName").value="";
      document.getElementById("newActPrice").value="";
      document.getElementById("newActRecall").value="";
      await loadMedicalActs();   // refresh the in-memory list for dropdowns
      await renderActsList();
    }else showToast(data.error||"Failed",true);
  }catch{showToast("Network error",true);}
}

async function updateAct(id){
  const name=(document.getElementById(`act-name-${id}`)?.value||"").trim().toUpperCase();
  const price=parseFloat(document.getElementById(`act-price-${id}`)?.value)||0;
  const reviewMonthsVal=document.getElementById(`act-recall-${id}`)?.value;
  const reviewMonths=reviewMonthsVal?parseInt(reviewMonthsVal):null;
  if(!name){showToast("Name cannot be empty",true);return;}
  try{
    const res=await fetch(`${API_BASE}/api/acts`,{method:"PUT",headers:{"Content-Type":"application/json",...authHeader()},body:JSON.stringify({id,name,price,review_months:reviewMonths})});
    const data=await res.json();
    if(res.ok){showToast("✅ Act updated");await loadMedicalActs();await renderActsList();}
    else showToast(data.error||"Failed",true);
  }catch{showToast("Network error",true);}
}

async function deleteAct(id){
  if(!confirm("Remove this act from the dropdown?\n\nIt will be hidden but existing invoices won't be affected."))return;
  try{
    const res=await fetch(`${API_BASE}/api/acts`,{method:"DELETE",headers:{"Content-Type":"application/json",...authHeader()},body:JSON.stringify({id})});
    const data=await res.json();
    if(res.ok){showToast("✅ Act removed");await loadMedicalActs();await renderActsList();}
    else showToast(data.error||"Failed",true);
  }catch{showToast("Network error",true);}
}