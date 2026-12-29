const KEY_RECORDS = "jasir_deliveries_v1";
const KEY_MASTERS = "jasir_masters_v1";
const KEY_SESSION = "jasir_session_v1";
const DB_NAME = "jasir_store_proofs_db";
const DB_STORE = "proofs";

const DEFAULT_MASTERS = {
  materials: [
    { name: "Blocks", unit: "pcs" },
    { name: "Timber", unit: "pcs" },
    { name: "Gum Poles", unit: "pcs" },
    { name: "Rock Sand", unit: "tonnes" },
    { name: "River Sand", unit: "tonnes" },
    { name: "Ballast", unit: "tonnes" },
    { name: "Cement", unit: "bags" },
    { name: "Steel", unit: "lengths" },
    { name: "Other", unit: "trips" },
  ],
  suppliers: ["Limuru Quarry Ltd", "Thika Hardware", "Kiambu Timber Yard", "Rift Valley Aggregates"],
};

const SAMPLE_DELIVERIES = [
  {
    id: "del_1",
    dateTime: new Date().toISOString().slice(0, 16),
    project: "Lari AHP — Block B1",
    material: "Ballast",
    quantity: 20,
    unit: "tonnes",
    trips: 2,
    lorryPlate: "KDJ 123A",
    driverName: "Peter Kamau",
    driverPhone: "0712 345 678",
    supplier: "Limuru Quarry Ltd",
    deliveryNoteNo: "DN-1042",
    amountKes: 54000,
    receivedBy: "Daniel Ndolo",
    remarks: "Good compaction size",
    proofId: null,
    proofType: null,
    proofName: null,
  },
  {
    id: "del_2",
    dateTime: new Date(Date.now() - 86400000 * 2).toISOString().slice(0, 16),
    project: "Lari AHP — Block C",
    material: "Blocks",
    quantity: 1500,
    unit: "pcs",
    trips: 1,
    lorryPlate: "KCY 882M",
    driverName: "Joseph Mwangi",
    driverPhone: "0720 111 222",
    supplier: "Kiambu Timber Yard",
    deliveryNoteNo: "DN-1039",
    amountKes: 105000,
    receivedBy: "Storekeeper Lari",
    remarks: "Minor edge chips ~1%",
    proofId: null,
    proofType: null,
    proofName: null,
  },
];

let session = null;
let masters = loadMasters();
let records = loadRecords();
let pendingProof = null; // { blob, type, name, previewUrl }

/* ---------- IndexedDB for Photos/PDFs ---------- */
function openProofDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveProof(id, blob, type, name) {
  const db = await openProofDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put({ id, blob, type, name });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function getProof(id) {
  if (!id) return null;
  const db = await openProofDB();
  return new Promise((resolve) => {
    const tx = db.transaction(DB_STORE, "readonly");
    const req = tx.objectStore(DB_STORE).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => resolve(null);
  });
}

/* ---------- Storage Helpers ---------- */
function loadMasters() {
  try { return JSON.parse(localStorage.getItem(KEY_MASTERS)) || structuredClone(DEFAULT_MASTERS); }
  catch { return structuredClone(DEFAULT_MASTERS); }
}
const saveMasters = () => localStorage.setItem(KEY_MASTERS, JSON.stringify(masters));

function loadRecords() {
  try {
    const raw = localStorage.getItem(KEY_RECORDS);
    if (raw) return JSON.parse(raw);
    localStorage.setItem(KEY_RECORDS, JSON.stringify(SAMPLE_DELIVERIES));
    return structuredClone(SAMPLE_DELIVERIES);
  } catch { return structuredClone(SAMPLE_DELIVERIES); }
}
const saveRecords = () => localStorage.setItem(KEY_RECORDS, JSON.stringify(records));

const fmtKES = (n) => "KES " + Number(n || 0).toLocaleString("en-KE", { maximumFractionDigits: 0 });
const fmtNum = (n) => Number(n || 0).toLocaleString("en-KE", { maximumFractionDigits: 2 });
const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(window._toast);
  window._toast = setTimeout(() => el.classList.add("hidden"), 2600);
}

/* ---------- Auth ---------- */
function initAuth() {
  try { session = JSON.parse(sessionStorage.getItem(KEY_SESSION)); } catch { session = null; }
  if (session?.role) enterApp();
}

document.getElementById("loginForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const role = document.getElementById("loginRole").value;
  const user = document.getElementById("loginUser").value.trim();
  const pin = document.getElementById("loginPin").value.trim();
  const valid = (role === "admin" && pin === "9999") || (role === "storekeeper" && pin === "1234");
  if (!valid) return showToast("Invalid PIN. Storekeeper: 1234, Admin: 9999.");
  session = { role, user };
  sessionStorage.setItem(KEY_SESSION, JSON.stringify(session));
  enterApp();
});

function enterApp() {
  document.getElementById("loginScreen").classList.add("hidden");
  document.getElementById("appShell").classList.remove("hidden");
  setText("roleBadge", `${session.role}: ${session.user}`);
  document.getElementById("receivedBy").value = session.user;
  resetFormDefaults();
  populateMasterSelects();
  renderAll();
}

document.getElementById("btnLogout").addEventListener("click", () => {
  sessionStorage.removeItem(KEY_SESSION);
  location.reload();
});

/* ---------- Navigation ---------- */
function switchTab(tab) {
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tab}`));
}

document.addEventListener("click", (e) => {
  const tabBtn = e.target.closest("[data-tab]");
  if (tabBtn) switchTab(tabBtn.dataset.tab);
});

/* ---------- Masters ---------- */
function populateMasterSelects() {
  const matSel = document.getElementById("materialType");
  const filterMat = document.getElementById("filterMaterial");
  const supSel = document.getElementById("supplierName");

  matSel.innerHTML = masters.materials.map((m) => `<option value="${m.name}" data-unit="${m.unit}">${m.name}</option>`).join("");
  filterMat.innerHTML = `<option value="">All Materials</option>` + masters.materials.map((m) => `<option value="${m.name}">${m.name}</option>`).join("");
  supSel.innerHTML = masters.suppliers.map((s) => `<option value="${s}">${s}</option>`).join("");

  document.getElementById("materialsList").innerHTML = masters.materials.map((m) => `<li class="chip">${m.name} (${m.unit})</li>`).join("");
  document.getElementById("suppliersList").innerHTML = masters.suppliers.map((s) => `<li class="chip">${s}</li>`).join("");
}

document.getElementById("materialType").addEventListener("change", (e) => {
  const opt = e.target.selectedOptions[0];
  if (opt?.dataset.unit) document.getElementById("unit").value = opt.dataset.unit;
});

document.getElementById("btnAddMaterial").addEventListener("click", () => {
  const name = document.getElementById("newMaterialName").value.trim();
  const unit = document.getElementById("newMaterialUnit").value;
  if (!name) return;
  if (!masters.materials.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
    masters.materials.push({ name, unit });
    saveMasters();
    populateMasterSelects();
    showToast(`Added material "${name}"`);
  }
  document.getElementById("newMaterialName").value = "";
});

document.getElementById("btnAddSupplier").addEventListener("click", () => {
  const name = document.getElementById("newSupplierName").value.trim();
  if (!name) return;
  if (!masters.suppliers.includes(name)) {
    masters.suppliers.push(name);
    saveMasters();
    populateMasterSelects();
    showToast(`Added supplier "${name}"`);
  }
  document.getElementById("newSupplierName").value = "";
});

/* ---------- File Upload Preview ---------- */
document.getElementById("docFile").addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  const prev = document.getElementById("uploadPreview");
  if (!file) { pendingProof = null; prev.classList.add("hidden"); return; }

  const url = URL.createObjectURL(file);
  pendingProof = { blob: file, type: file.type, name: file.name, previewUrl: url };
  prev.classList.remove("hidden");
  prev.innerHTML = file.type.startsWith("image/")
    ? `<img src="${url}" alt="Delivery Note Preview" />`
    : `<span class="thumb-badge">PDF Selected: ${file.name}</span>`;
});

/* ---------- Delivery Form Submit ---------- */
function resetFormDefaults() {
  document.getElementById("deliveryForm").reset();
  document.getElementById("editId").value = "";
  document.getElementById("formTitle").textContent = "Record Material Delivery";
  document.getElementById("btnCancelEdit").classList.add("hidden");
  document.getElementById("uploadPreview").classList.add("hidden");
  document.getElementById("deliveryDateTime").value = new Date().toISOString().slice(0, 16);
  document.getElementById("projectSite").value = "Lari AHP — Block B1";
  document.getElementById("receivedBy").value = session?.user || "";
  pendingProof = null;
}

document.getElementById("btnCancelEdit").addEventListener("click", () => {
  resetFormDefaults();
  switchTab("records");
});

document.getElementById("deliveryForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const editId = document.getElementById("editId").value;
  const existing = editId ? records.find((r) => r.id === editId) : null;
  const id = editId || "del_" + Date.now();

  let proofId = existing?.proofId || null;
  let proofType = existing?.proofType || null;
  let proofName = existing?.proofName || null;

  if (pendingProof) {
    proofId = "proof_" + id;
    proofType = pendingProof.type;
    proofName = pendingProof.name;
    await saveProof(proofId, pendingProof.blob, proofType, proofName);
  }

  const entry = {
    id,
    dateTime: document.getElementById("deliveryDateTime").value,
    project: document.getElementById("projectSite").value.trim(),
    material: document.getElementById("materialType").value,
    quantity: Number(document.getElementById("quantity").value) || 0,
    unit: document.getElementById("unit").value,
    trips: Number(document.getElementById("trips").value) || 1,
    lorryPlate: document.getElementById("lorryPlate").value.trim().toUpperCase(),
    driverName: document.getElementById("driverName").value.trim(),
    driverPhone: document.getElementById("driverPhone").value.trim(),
    supplier: document.getElementById("supplierName").value,
    deliveryNoteNo: document.getElementById("deliveryNoteNo").value.trim(),
    amountKes: Number(document.getElementById("amountKes").value) || 0,
    receivedBy: document.getElementById("receivedBy").value.trim(),
    remarks: document.getElementById("remarks").value.trim(),
    proofId,
    proofType,
    proofName,
  };

  if (existing) records = records.map((r) => (r.id === id ? entry : r));
  else records.unshift(entry);

  saveRecords();
  resetFormDefaults();
  renderAll();
  showToast(existing ? "Delivery updated." : "Delivery recorded.");
  switchTab("records");
});

/* ---------- Filtering & Rendering ---------- */
function getFilteredRecords() {
  const q = document.getElementById("searchQuery").value.trim().toLowerCase();
  const mat = document.getElementById("filterMaterial").value;
  const from = document.getElementById("filterFrom").value;
  const to = document.getElementById("filterTo").value;

  return records.filter((r) => {
    const day = (r.dateTime || "").slice(0, 10);
    if (mat && r.material !== mat) return false;
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (q) {
      const hay = `${r.lorryPlate} ${r.supplier} ${r.material} ${r.deliveryNoteNo} ${r.driverName} ${r.project}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderDashboard() {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const weekAgo = new Date(now - 7 * 86400000).toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);

  setText("kpiToday", records.filter((r) => (r.dateTime || "").startsWith(todayStr)).length);
  setText("kpiWeek", records.filter((r) => (r.dateTime || "").slice(0, 10) >= weekAgo).length);
  setText("kpiMonth", records.filter((r) => (r.dateTime || "").startsWith(monthPrefix)).length);
  setText("kpiSpend", fmtKES(records.reduce((s, r) => s + (Number(r.amountKes) || 0), 0)));

  const matMap = new Map(), lorryMap = new Map(), supMap = new Map();
  records.forEach((r) => {
    const m = matMap.get(r.material) || { trips: 0, qty: 0, unit: r.unit, amt: 0 };
    m.trips += Number(r.trips) || 0; m.qty += Number(r.quantity) || 0; m.amt += Number(r.amountKes) || 0;
    matMap.set(r.material, m);

    const l = lorryMap.get(r.lorryPlate) || { trips: 0, count: 0, last: `${r.driverName || "-"} / ${r.material}` };
    l.trips += Number(r.trips) || 0; l.count += 1; l.last = `${r.driverName || "-"} / ${r.material}`;
    lorryMap.set(r.lorryPlate, l);

    const s = supMap.get(r.supplier) || { count: 0, trips: 0, amt: 0 };
    s.count += 1; s.trips += Number(r.trips) || 0; s.amt += Number(r.amountKes) || 0;
    supMap.set(r.supplier, s);
  });

  document.getElementById("dashMaterialBody").innerHTML = [...matMap.entries()].map(([k, v]) => `
    <tr><td><strong>${k}</strong></td><td class="num">${v.trips}</td><td class="num">${fmtNum(v.qty)} ${v.unit}</td><td class="num">${fmtKES(v.amt)}</td></tr>
  `).join("") || `<tr><td colspan="4" class="muted">No data</td></tr>`;

  document.getElementById("dashLorryBody").innerHTML = [...lorryMap.entries()].map(([k, v]) => `
    <tr><td><strong>${k}</strong></td><td>${v.last}</td><td class="num">${v.trips}</td><td class="num">${v.count}</td></tr>
  `).join("") || `<tr><td colspan="4" class="muted">No data</td></tr>`;

  document.getElementById("dashSupplierBody").innerHTML = [...supMap.entries()].map(([k, v]) => `
    <tr><td><strong>${k}</strong></td><td class="num">${v.count}</td><td class="num">${v.trips}</td><td class="num">${fmtKES(v.amt)}</td></tr>
  `).join("") || `<tr><td colspan="4" class="muted">No data</td></tr>`;
}

function renderRecords() {
  const list = getFilteredRecords();
  const isAdmin = session?.role === "admin";
  document.getElementById("recordsBody").innerHTML = list.map((r) => `
    <tr data-view="${r.id}">
      <td>${(r.dateTime || "").replace("T", " ")}</td>
      <td><strong>${r.material}</strong></td>
      <td class="num">${fmtNum(r.quantity)} ${r.unit}</td>
      <td class="num">${r.trips}</td>
      <td>${r.lorryPlate}</td>
      <td>${r.supplier}</td>
      <td>${r.deliveryNoteNo}</td>
      <td>${r.proofId ? `<span class="thumb-badge">${r.proofType?.startsWith("image/") ? "Photo" : "PDF"}</span>` : `<span class="muted">None</span>`}</td>
      <td onclick="event.stopPropagation()">
        <div class="btn-group">
          ${isAdmin ? `<button class="btn btn-outline btn-sm" data-edit="${r.id}">Edit</button><button class="btn btn-danger btn-sm" data-del="${r.id}">Del</button>` : `<button class="btn btn-outline btn-sm" data-view="${r.id}">View</button>`}
        </div>
      </td>
    </tr>
  `).join("") || `<tr><td colspan="9" class="muted" style="text-align:center">No matching deliveries.</td></tr>`;
}

function renderAll() {
  renderDashboard();
  renderRecords();
}

["searchQuery", "filterMaterial", "filterFrom", "filterTo"].forEach((id) => {
  document.getElementById(id).addEventListener("input", renderRecords);
});

/* ---------- Modal View / Edit / Delete ---------- */
document.getElementById("recordsBody").addEventListener("click", async (e) => {
  const viewId = e.target.closest("[data-view]")?.dataset.view;
  const editId = e.target.dataset.edit;
  const delId = e.target.dataset.del;

  if (delId && session?.role === "admin") {
    records = records.filter((r) => r.id !== delId);
    saveRecords();
    renderAll();
    showToast("Record deleted.");
    return;
  }

  if (editId && session?.role === "admin") {
    const r = records.find((x) => x.id === editId);
    if (!r) return;
    document.getElementById("editId").value = r.id;
    document.getElementById("deliveryDateTime").value = r.dateTime;
    document.getElementById("projectSite").value = r.project;
    document.getElementById("materialType").value = r.material;
    document.getElementById("quantity").value = r.quantity;
    document.getElementById("unit").value = r.unit;
    document.getElementById("trips").value = r.trips;
    document.getElementById("lorryPlate").value = r.lorryPlate;
    document.getElementById("driverName").value = r.driverName || "";
    document.getElementById("driverPhone").value = r.driverPhone || "";
    document.getElementById("supplierName").value = r.supplier;
    document.getElementById("deliveryNoteNo").value = r.deliveryNoteNo;
    document.getElementById("amountKes").value = r.amountKes || "";
    document.getElementById("receivedBy").value = r.receivedBy;
    document.getElementById("remarks").value = r.remarks || "";
    document.getElementById("formTitle").textContent = `Edit Delivery — ${r.deliveryNoteNo}`;
    document.getElementById("btnCancelEdit").classList.remove("hidden");
    switchTab("add");
    return;
  }

  if (viewId) {
    const r = records.find((x) => x.id === viewId);
    if (!r) return;
    const proof = await getProof(r.proofId);
    let proofHtml = `<p class="muted">No delivery note / invoice uploaded.</p>`;
    if (proof?.blob) {
      const url = URL.createObjectURL(proof.blob);
      proofHtml = proof.type?.startsWith("image/")
        ? `<img src="${url}" alt="Delivery Note" />`
        : `<a class="btn btn-primary" href="${url}" target="_blank" rel="noopener">Open Uploaded PDF: ${proof.name}</a>`;
    }

    setText("modalTitle", `${r.material} — ${r.deliveryNoteNo}`);
    document.getElementById("modalBody").innerHTML = `
      <div class="modal-grid">
        <div><strong>Date/Time:</strong><br>${(r.dateTime || "").replace("T", " ")}</div>
        <div><strong>Site:</strong><br>${r.project}</div>
        <div><strong>Quantity &amp; Trips:</strong><br>${fmtNum(r.quantity)} ${r.unit} (${r.trips} trips)</div>
        <div><strong>Lorry Plate:</strong><br>${r.lorryPlate}</div>
        <div><strong>Driver:</strong><br>${r.driverName || "-"} (${r.driverPhone || "-"})</div>
        <div><strong>Supplier:</strong><br>${r.supplier}</div>
        <div><strong>Amount:</strong><br>${fmtKES(r.amountKes)}</div>
        <div><strong>Received By:</strong><br>${r.receivedBy}</div>
      </div>
      <p style="margin-bottom:0.85rem"><strong>Remarks:</strong> ${r.remarks || "-"}</p>
      <div class="modal-proof">${proofHtml}</div>
    `;
    document.getElementById("detailModal").classList.remove("hidden");
  }
});

document.getElementById("btnCloseModal").addEventListener("click", () => {
  document.getElementById("detailModal").classList.add("hidden");
});

/* ---------- Exports ---------- */
document.getElementById("btnExportExcel").addEventListener("click", () => {
  if (!window.XLSX) return showToast("Excel library offline.");
  const rows = getFilteredRecords().map((r) => ({
    DateTime: r.dateTime, Site: r.project, Material: r.material, Qty: r.quantity, Unit: r.unit,
    Trips: r.trips, LorryPlate: r.lorryPlate, Driver: r.driverName, Supplier: r.supplier,
    DeliveryNoteNo: r.deliveryNoteNo, AmountKES: r.amountKes, ReceivedBy: r.receivedBy, Remarks: r.remarks,
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Deliveries");
  XLSX.writeFile(wb, "Site_Store_Deliveries.xlsx");
});

document.getElementById("btnExportPdf").addEventListener("click", () => {
  if (!window.jspdf?.jsPDF) return showToast("PDF library offline.");
  const doc = new window.jspdf.jsPDF({ orientation: "landscape" });
  doc.text("Site Store Delivery Report (KES)", 14, 14);
  const body = getFilteredRecords().map((r) => [
    (r.dateTime || "").replace("T", " "), r.material, `${r.quantity} ${r.unit}`, r.trips,
    r.lorryPlate, r.supplier, r.deliveryNoteNo, fmtKES(r.amountKes), r.receivedBy,
  ]);
  doc.autoTable({
    startY: 20,
    head: [["Date", "Material", "Qty", "Trips", "Plate", "Supplier", "DN No.", "Amount", "Received By"]],
    body,
  });
  doc.save("Site_Store_Deliveries.pdf");
});

initAuth();