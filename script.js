/**
 * Asynchronous Local Storage Interface
 */
const StorageEngine = {
  async getHistory() {
    return JSON.parse(localStorage.getItem("inspect_hist")) || {};
  },
  async saveHistory(data) {
    localStorage.setItem("inspect_hist", JSON.stringify(data));
  },
  async getTemplates() {
    return JSON.parse(localStorage.getItem("inspect_layouts")) || {};
  },
  async saveTemplates(data) {
    localStorage.setItem("inspect_layouts", JSON.stringify(data));
  },
};

const DOM = {
  globalLoader: document.getElementById("globalLoader"),
  searchDate: document.getElementById("searchDate"),
  searchBtn: document.getElementById("searchBtn"),
  searchFeedback: document.getElementById("searchFeedback"),
  orgName: document.getElementById("orgName"),
  location: document.getElementById("location"),
  dept: document.getElementById("dept"),
  equipName: document.getElementById("equipName"),
  techName: document.getElementById("techName"),
  inspectionDate: document.getElementById("inspectionDate"),
  saveTemplateBtn: document.getElementById("saveTemplateBtn"),
  templateSelector: document.getElementById("templateSelector"),
  loadTemplateBtn: document.getElementById("loadTemplateBtn"),
  resetTemplateBtn: document.getElementById("resetTemplateBtn"),
  customTaskForm: document.getElementById("customTaskForm"),
  targetSubAssembly: document.getElementById("targetSubAssembly"),
  targetTaskActivity: document.getElementById("targetTaskActivity"),
  formErrorMessage: document.getElementById("formErrorMessage"),
  checklistGridBody: document.getElementById("checklistGridBody"),
  liveTimestamp: document.getElementById("liveTimestamp"),
  cameraModal: document.getElementById("cameraModal"),
  videoFeed: document.getElementById("videoFeed"),
  recordingTimer: document.getElementById("recordingTimer"),
  captureActionBtn: document.getElementById("captureActionBtn"),
  closeCameraBtn: document.getElementById("closeCameraBtn"),
  saveInspectionBtn: document.getElementById("saveInspectionBtn"),
  exportFileName: document.getElementById("exportFileName"),
  exportFormatSelector: document.getElementById("exportFormatSelector"),
  exportFileBtn: document.getElementById("exportFileBtn"),
};

let trackingTasksList = [];
let structuralTemplatesCache = {};
let historicalLogsCache = {};
let activelySelectedRowTargetId = null;
let mediaStreamHardwareLink = null;
let hardwareMediaRecorderInstance = null;
let capturedRecordedChunksCache = [];
let dynamicRecordingIntervalCounter = null;

function toggleLoading(show) {
  if (show) DOM.globalLoader.classList.remove("hidden");
  else DOM.globalLoader.classList.add("hidden");
}

function updateClockTimestamp(customTimeStr = null) {
  DOM.liveTimestamp.textContent = `Shift Log Initiated: ${customTimeStr || new Date().toLocaleTimeString()}`;
}

/**
 * Arranges task lists chronologically into categorized Sub-Assembly data groups
 */
function organizeAndRenderHierarchicalTable() {
  DOM.checklistGridBody.innerHTML = "";

  if (trackingTasksList.length === 0) {
    DOM.checklistGridBody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#64748b; padding:1.5rem;">No inspection tasks configured. Add checklist items manually above or load a template.</td></tr>`;
    return;
  }

  const structuredClusters = {};
  trackingTasksList.forEach((task) => {
    const title = task.subAssembly.toUpperCase().trim();
    if (!structuredClusters[title]) structuredClusters[title] = [];
    structuredClusters[title].push(task);
  });

  for (const subAssemblyTitle in structuredClusters) {
    const headingRow = document.createElement("tr");
    headingRow.className = "subassembly-heading-row";
    headingRow.innerHTML = `<td colspan="5">📂 SUB-ASSEMBLY: ${subAssemblyTitle}</td>`;
    DOM.checklistGridBody.appendChild(headingRow);

    structuredClusters[subAssemblyTitle].forEach((task) => {
      const taskRow = document.createElement("tr");

      if (task.status === "DEVIATION") taskRow.className = "status-deviation";
      else if (task.status === "CRITICAL")
        taskRow.className = "status-critical";

      let mediaPreviewUI = `<button type="button" class="camera-trigger-btn" onclick="openCameraPortal(${task.id})">📸 Media Hub</button>`;
      if (task.mediaData) {
        const isVideo = task.mediaData.startsWith("data:video");
        mediaPreviewUI = `
                    <div class="media-preview-box">
                        ${isVideo ? `<video src="${task.mediaData}" class="preview-asset" controls playsinline></video>` : `<img src="${task.mediaData}" class="preview-asset" alt="Evidence">`}
                        <button type="button" class="camera-trigger-btn" onclick="openCameraPortal(${task.id})">Retake</button>
                    </div>`;
      }

      taskRow.innerHTML = `
                <td>
                    <input type="text" value="${task.activity}" onchange="modifyTaskRowData(${task.id}, 'activity', this.value)">
                </td>
                <td>
                    <select onchange="modifyTaskRowData(${task.id}, 'status', this.value)">
                        <option value="OK" ${task.status === "OK" ? "selected" : ""}>🟢 OK</option>
                        <option value="DEVIATION" ${task.status === "DEVIATION" ? "selected" : ""}>⚠️ DEVIATION</option>
                        <option value="CRITICAL" ${task.status === "CRITICAL" ? "selected" : ""}>❌ CRITICAL</option>
                    </select>
                </td>
                <td>
                    <input type="text" placeholder="Add custom notes..." value="${task.observation}" onchange="modifyTaskRowData(${task.id}, 'observation', this.value)">
                </td>
                <td>${mediaPreviewUI}</td>
                <td>
                    <button type="button" style="background:none; border:none; color:#ef4444; cursor:pointer;" onclick="deleteTaskItem(${task.id})">🗑️</button>
                </td>
            `;
      DOM.checklistGridBody.appendChild(taskRow);
    });
  }
}

function modifyTaskRowData(id, key, val) {
  const idx = trackingTasksList.findIndex((t) => t.id === id);
  if (idx !== -1) {
    trackingTasksList[idx][key] = val;
    if (key === "status") organizeAndRenderHierarchicalTable();
  }
}

function deleteTaskItem(id) {
  trackingTasksList = trackingTasksList.filter((t) => t.id !== id);
  organizeAndRenderHierarchicalTable();
}

DOM.customTaskForm.addEventListener("submit", (e) => {
  e.preventDefault();
  DOM.formErrorMessage.classList.add("hidden");

  const subName = DOM.targetSubAssembly.value.trim().toUpperCase();
  const taskText = DOM.targetTaskActivity.value.trim();

  const isDuplicate = trackingTasksList.some(
    (t) =>
      t.subAssembly.toUpperCase() === subName &&
      t.activity.toLowerCase() === taskText.toLowerCase(),
  );
  if (isDuplicate) {
    DOM.formErrorMessage.textContent =
      "Error: This specific task already exists under this Sub-Assembly.";
    DOM.formErrorMessage.classList.remove("hidden");
    return;
  }

  trackingTasksList.push({
    id: Date.now() + Math.random(),
    subAssembly: subName,
    activity: taskText,
    status: "OK",
    observation: "",
    mediaData: null,
  });

  DOM.targetTaskActivity.value = "";
  organizeAndRenderHierarchicalTable();
});

DOM.equipName.addEventListener("input", () => {
  trackingTasksList = [];
  organizeAndRenderHierarchicalTable();
});

DOM.resetTemplateBtn.addEventListener("click", () => {
  if (
    confirm(
      "Are you sure you want to clear the active task sheet metrics completely?",
    )
  ) {
    trackingTasksList = [];
    DOM.customTaskForm.reset();
    organizeAndRenderHierarchicalTable();
  }
});

DOM.saveTemplateBtn.addEventListener("click", async () => {
  const modelKey = DOM.equipName.value.trim();
  if (!modelKey) {
    alert("Please enter an Equipment Name before saving a layout template.");
    return;
  }

  const dynamicLayoutStructure = trackingTasksList.map((t) => ({
    subAssembly: t.subAssembly,
    activity: t.activity,
  }));

  toggleLoading(true);
  structuralTemplatesCache[modelKey] = dynamicLayoutStructure;
  await StorageEngine.saveTemplates(structuralTemplatesCache);
  toggleLoading(false);

  rehydrateTemplateDropdownList();
  alert(`Template layout saved successfully for: [${modelKey}]`);
});

DOM.loadTemplateBtn.addEventListener("click", () => {
  const selection = DOM.templateSelector.value;
  if (!selection || !structuralTemplatesCache[selection]) return;

  DOM.equipName.value = selection;
  trackingTasksList = structuralTemplatesCache[selection].map((t, idx) => ({
    id: Date.now() + idx,
    subAssembly: t.subAssembly,
    activity: t.activity,
    status: "OK",
    observation: "",
    mediaData: null,
  }));

  organizeAndRenderHierarchicalTable();
});

function rehydrateTemplateDropdownList() {
  DOM.templateSelector.innerHTML =
    '<option value="">-- Load Saved Equipment Template Layout --</option>';
  Object.keys(structuralTemplatesCache).forEach((key) => {
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = key;
    DOM.templateSelector.appendChild(opt);
  });
}

/**
 * Camera Portal Controller
 */
async function openCameraPortal(rowId) {
  activelySelectedRowTargetId = rowId;
  DOM.cameraModal.classList.remove("hidden");
  capturedRecordedChunksCache = [];

  const chosenMode = document.querySelector(
    'input[name="mediaMode"]:checked',
  ).value;
  DOM.captureActionBtn.textContent =
    chosenMode === "image"
      ? "📸 Snap Picture Frame"
      : "🔴 Begin Recording Video";

  try {
    mediaStreamHardwareLink = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: chosenMode === "video",
    });
    DOM.videoFeed.srcObject = mediaStreamHardwareLink;
  } catch (err) {
    alert("Camera Access Error: Ensure camera permissions are allowed.");
    shutdownCameraPortal();
  }
}

document.getElementsByName("mediaMode").forEach((el) => {
  el.addEventListener("change", (e) => {
    DOM.captureActionBtn.textContent =
      e.target.value === "image"
        ? "📸 Snap Picture Frame"
        : "🔴 Begin Recording Video";
  });
});

DOM.captureActionBtn.addEventListener("click", () => {
  const mode = document.querySelector('input[name="mediaMode"]:checked').value;

  if (mode === "image") {
    const canv = document.createElement("canvas");
    canv.width = DOM.videoFeed.videoWidth;
    canv.height = DOM.videoFeed.videoHeight;
    canv.getContext("2d").drawImage(DOM.videoFeed, 0, 0);

    applyCapturedMediaDataToRow(canv.toDataURL("image/jpeg", 0.85));
    shutdownCameraPortal();
  } else {
    if (
      hardwareMediaRecorderInstance &&
      hardwareMediaRecorderInstance.state === "recording"
    ) {
      hardwareMediaRecorderInstance.stop();
      DOM.captureActionBtn.textContent = "🔴 Begin Recording Video";
      clearInterval(dynamicRecordingIntervalCounter);
      DOM.recordingTimer.classList.add("hidden");
    } else {
      startRecordingVideoTrack();
    }
  }
});

function startRecordingVideoTrack() {
  capturedRecordedChunksCache = [];

  let options = { mimeType: "video/webm" };
  if (MediaRecorder.isTypeSupported("video/mp4")) {
    options = { mimeType: "video/mp4" };
  } else if (MediaRecorder.isTypeSupported("video/webm;codecs=vp9")) {
    options = { mimeType: "video/webm;codecs=vp9" };
  } else if (MediaRecorder.isTypeSupported("video/webm;codecs=vp8")) {
    options = { mimeType: "video/webm;codecs=vp8" };
  }

  hardwareMediaRecorderInstance = new MediaRecorder(
    mediaStreamHardwareLink,
    options,
  );
  const selectedMime = hardwareMediaRecorderInstance.mimeType;

  hardwareMediaRecorderInstance.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) capturedRecordedChunksCache.push(e.data);
  };

  hardwareMediaRecorderInstance.onstop = () => {
    const videoBlob = new Blob(capturedRecordedChunksCache, {
      type: selectedMime,
    });
    const reader = new FileReader();
    reader.readAsDataURL(videoBlob);
    reader.onloadend = () => {
      applyCapturedMediaDataToRow(reader.result);
      shutdownCameraPortal();
    };
  };

  hardwareMediaRecorderInstance.start();
  DOM.captureActionBtn.textContent = "⏹️ Stop Recording";

  let elapsedSeconds = 0;
  DOM.recordingTimer.textContent = "REC: 00s";
  DOM.recordingTimer.classList.remove("hidden");
  dynamicRecordingIntervalCounter = setInterval(() => {
    elapsedSeconds++;
    DOM.recordingTimer.textContent = `REC: ${elapsedSeconds.toString().padStart(2, "0")}s`;
  }, 1000);
}

function applyCapturedMediaDataToRow(dataUri) {
  const idx = trackingTasksList.findIndex(
    (t) => t.id === activelySelectedRowTargetId,
  );
  if (idx !== -1) {
    trackingTasksList[idx].mediaData = dataUri;
    organizeAndRenderHierarchicalTable();
  }
}

function shutdownCameraPortal() {
  if (mediaStreamHardwareLink)
    mediaStreamHardwareLink.getTracks().forEach((track) => track.stop());
  clearInterval(dynamicRecordingIntervalCounter);
  mediaStreamHardwareLink = null;
  hardwareMediaRecorderInstance = null;
  DOM.recordingTimer.classList.add("hidden");
  DOM.cameraModal.classList.add("hidden");
}

DOM.closeCameraBtn.addEventListener("click", shutdownCameraPortal);

/**
 * Commits active inspection log to storage
 */
DOM.saveInspectionBtn.addEventListener("click", async () => {
  const calendarDateKey = DOM.inspectionDate.value;
  if (!calendarDateKey) {
    alert(
      "Missing Parameter Context: Select an Inspection Run Date to save history.",
    );
    return;
  }

  const payload = {
    meta: {
      organisation: DOM.orgName.value,
      location: DOM.location.value,
      department: DOM.dept.value,
      equipmentName: DOM.equipName.value,
      technician: DOM.techName.value || "Field Operator Log",
      timestamp: new Date().toLocaleTimeString(),
    },
    records: trackingTasksList,
  };

  toggleLoading(true);
  historicalLogsCache[calendarDateKey] = payload;
  await StorageEngine.saveHistory(historicalLogsCache);
  toggleLoading(false);

  alert(`Inspection history successfully saved for: [${calendarDateKey}]`);
});

/**
 * Fetch & Reuse Inspection History by Date Target
 */
DOM.searchBtn.addEventListener("click", async () => {
  const targetDate = DOM.searchDate.value;
  DOM.searchFeedback.classList.add("hidden");

  if (!targetDate) {
    alert("Please select a date to search inspection history.");
    return;
  }

  toggleLoading(true);
  historicalLogsCache = await StorageEngine.getHistory();
  toggleLoading(false);

  const dataMatch = historicalLogsCache[targetDate];
  if (!dataMatch) {
    DOM.searchFeedback.innerHTML = `❌ No inspection records found for date: <strong>${targetDate}</strong>`;
    DOM.searchFeedback.style.backgroundColor = "#fef2f2";
    DOM.searchFeedback.style.color = "#b91c1c";
    DOM.searchFeedback.classList.remove("hidden");
    return;
  }

  DOM.inspectionDate.value = targetDate;
  DOM.orgName.value = dataMatch.meta.organisation || "";
  DOM.location.value = dataMatch.meta.location || "";
  DOM.dept.value = dataMatch.meta.department || "";
  DOM.equipName.value = dataMatch.meta.equipmentName || "";
  DOM.techName.value = dataMatch.meta.technician || "";

  updateClockTimestamp(dataMatch.meta.timestamp);
  trackingTasksList = dataMatch.records || [];
  organizeAndRenderHierarchicalTable();

  DOM.searchFeedback.innerHTML = `🎯 Historical log for <strong>${targetDate}</strong> loaded into editor! You can modify tasks, re-save, or export this report.`;
  DOM.searchFeedback.style.backgroundColor = "#f0fdf4";
  DOM.searchFeedback.style.color = "#15803d";
  DOM.searchFeedback.classList.remove("hidden");
});

/**
 * Generates Document HTML Markup String
 */
function buildFullReportHTMLMarkup(format, userDefinedName) {
  const totalTasks = trackingTasksList.length;
  const countOK = trackingTasksList.filter((t) => t.status === "OK").length;
  const countDeviation = trackingTasksList.filter(
    (t) => t.status === "DEVIATION",
  ).length;
  const countCritical = trackingTasksList.filter(
    (t) => t.status === "CRITICAL",
  ).length;

  let overallHealthStatus = "PASS - Equipment Fully Operational";
  let statusBadgeColor = "#10b981"; // Green
  if (countCritical > 0) {
    overallHealthStatus = "FAIL - Critical Attention Required";
    statusBadgeColor = "#ef4444"; // Red
  } else if (countDeviation > 0) {
    overallHealthStatus = "WARNING - Deviations Recorded";
    statusBadgeColor = "#f59e0b"; // Amber
  }

  const structuredClusters = {};
  trackingTasksList.forEach((task) => {
    const title = task.subAssembly.toUpperCase().trim();
    if (!structuredClusters[title]) structuredClusters[title] = [];
    structuredClusters[title].push(task);
  });

  let reportTableBodyHTML = "";
  for (const subTitle in structuredClusters) {
    reportTableBodyHTML += `
            <tr style="background-color: #f1f5f9; font-weight: bold; color: #1A3C5E;">
                <td colspan="4" style="padding: 10px; border: 1px solid #cbd5e1;">📂 SUB-ASSEMBLY: ${subTitle}</td>
            </tr>`;

    structuredClusters[subTitle].forEach((task) => {
      let statusStyle = "background-color: #dcfce7; color: #15803d;"; // OK
      if (task.status === "DEVIATION")
        statusStyle = "background-color: #fef3c7; color: #92400e;";
      if (task.status === "CRITICAL")
        statusStyle = "background-color: #fee2e2; color: #991b1b;";

      let mediaHTML =
        '<em style="color:#94a3b8; font-size:12px;">No media attached</em>';
      if (task.mediaData) {
        if (task.mediaData.startsWith("data:video")) {
          if (format === "html") {
            mediaHTML = `
                            <video controls playsinline preload="auto" style="width:220px; max-height:150px; border-radius:6px; border:1px solid #cbd5e1; background:#000;">
                                <source src="${task.mediaData}">
                                Your browser does not support inline video playback.
                            </video>`;
          } else if (format === "doc") {
            mediaHTML = `<span style="font-size:12px; color:#475569; font-weight:bold;">🎥 [Video Attached in Online/HTML Version]</span>`;
          } else {
            mediaHTML = `<span style="font-size:12px; color:#1e293b; font-weight:bold;">🎥 Video Recorded</span>`;
          }
        } else {
          mediaHTML = `<img src="${task.mediaData}" style="max-width:180px; max-height:130px; border-radius:6px; border:1px solid #cbd5e1; object-fit:cover;" alt="Evidence"/>`;
        }
      }

      reportTableBodyHTML += `
                <tr>
                    <td style="padding: 8px; border: 1px solid #cbd5e1;">${task.activity}</td>
                    <td style="padding: 8px; border: 1px solid #cbd5e1; font-weight: bold; text-align: center; ${statusStyle}">${task.status}</td>
                    <td style="padding: 8px; border: 1px solid #cbd5e1;">${task.observation || "-"}</td>
                    <td style="padding: 8px; border: 1px solid #cbd5e1; text-align: center;">${mediaHTML}</td>
                </tr>`;
    });
  }

  return `
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>${userDefinedName}</title>
            <style>
                body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; margin: 25px; color: #1e293b; background-color: #ffffff; }
                h1 { color: #1A3C5E; border-bottom: 2px solid #1A3C5E; padding-bottom: 8px; font-size: 24px; }
                .meta-table, .report-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                .meta-table td { padding: 8px; border: 1px solid #e2e8f0; font-size: 14px; }
                .summary-card { background: #f8fafc; border-left: 5px solid ${statusBadgeColor}; padding: 15px; margin-bottom: 25px; border-radius: 6px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
                .summary-card h3 { margin: 0 0 10px 0; color: #1e293b; font-size: 16px; }
                .report-table th { background: #1A3C5E; color: white; padding: 10px; border: 1px solid #1A3C5E; font-size: 13px; text-transform: uppercase; }
                .stat-box { display: inline-block; margin-right: 20px; font-weight: bold; font-size: 14px; }
                video, img { display: block; margin: 0 auto; }
            </style>
        </head>
        <body>
            <h1>⚙️ Running Inspection Assessment Report</h1>
            <table class="meta-table">
                <tr>
                    <td><strong>Organisation:</strong> ${DOM.orgName.value || "N/A"}</td>
                    <td><strong>Location / Area:</strong> ${DOM.location.value || "N/A"}</td>
                </tr>
                <tr>
                    <td><strong>Department:</strong> ${DOM.dept.value || "N/A"}</td>
                    <td><strong>Equipment Name:</strong> ${DOM.equipName.value || "N/A"}</td>
                </tr>
                <tr>
                    <td><strong>Technician:</strong> ${DOM.techName.value || "N/A"}</td>
                    <td><strong>Inspection Run Date:</strong> ${DOM.inspectionDate.value || "N/A"}</td>
                </tr>
            </table>
            <div class="summary-card">
                <h3>Executive Summary & Analysis</h3>
                <p><strong>Overall Asset Health:</strong> <span style="color: ${statusBadgeColor}; font-weight: bold;">${overallHealthStatus}</span></p>
                <div style="margin-top: 10px;">
                    <span class="stat-box">Total Tasks: ${totalTasks}</span>
                    <span class="stat-box" style="color: #15803d;">Passed (OK): ${countOK}</span>
                    <span class="stat-box" style="color: #b45309;">Deviations: ${countDeviation}</span>
                    <span class="stat-box" style="color: #b91c1c;">Critical Issues: ${countCritical}</span>
                </div>
            </div>
            <h3 style="color:#1A3C5E;">Detailed Inspection Checkpoint Breakdown</h3>
            <table class="report-table">
                <thead>
                    <tr>
                        <th style="width: 30%;">Task / Activity</th>
                        <th style="width: 15%;">Status</th>
                        <th style="width: 30%;">Observations / Notes</th>
                        <th style="width: 25%;">High-Res Media Evidence</th>
                    </tr>
                </thead>
                <tbody>
                    ${reportTableBodyHTML}
                </tbody>
            </table>
            <footer style="margin-top: 40px; font-size: 11px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 10px;">
                Generated automatically by Running Inspection Tracker System on ${new Date().toLocaleString()}
            </footer>
        </body>
        </html>`;
}

/**
 * Direct Platform Share Command Handler (Email, WhatsApp, Slack, Teams)
 */
async function shareReportDirectlyToPlatform() {
  if (trackingTasksList.length === 0) {
    alert("Action Cancelled: Cannot share an empty inspection report.");
    return;
  }

  const userDefinedName =
    DOM.exportFileName.value.trim().replace(/[^a-z0-9]/gi, "_") ||
    `Inspection_Report_${DOM.inspectionDate.value || "Draft"}`;
  const fullReportHTML = buildFullReportHTMLMarkup("html", userDefinedName);
  const fileName = `${userDefinedName}.html`;
  const reportBlob = new Blob([fullReportHTML], { type: "text/html" });
  const fileToShare = new File([reportBlob], fileName, { type: "text/html" });

  const shareSubject = `Inspection Report: ${DOM.equipName.value || "Equipment"} - ${DOM.inspectionDate.value}`;
  const shareText = `Please find attached the running inspection report for ${DOM.equipName.value || "the requested equipment"}.`;

  // Attempt Direct Native Web Sharing (Supported on modern Desktop/Mobile devices)
  if (navigator.canShare && navigator.canShare({ files: [fileToShare] })) {
    try {
      await navigator.share({
        title: shareSubject,
        text: shareText,
        files: [fileToShare],
      });
      return;
    } catch (shareErr) {
      if (shareErr.name !== "AbortError")
        console.error("Share failure:", shareErr);
    }
  }

  // Fallback for Mail Client Integration if native file sharing is unavailable
  downloadBlob(fullReportHTML, fileName, "text/html");

  const mailtoUrl = `mailto:?subject=${encodeURIComponent(shareSubject)}&body=${encodeURIComponent(shareText + "\n\n(Note: The HTML report file has been saved to your downloads folder. Please attach it to this email.)")}`;
  window.location.href = mailtoUrl;
}

/**
 * Report Summary Generator & Formatted Document Exporter
 */
DOM.exportFileBtn.addEventListener("click", () => {
  if (trackingTasksList.length === 0) {
    alert("Action Cancelled: Cannot export an empty inspection report.");
    return;
  }

  const format = DOM.exportFormatSelector.value;
  const userDefinedName =
    DOM.exportFileName.value.trim().replace(/[^a-z0-9]/gi, "_") ||
    `Inspection_Report_${DOM.inspectionDate.value || "Draft"}`;
  const fullReportHTML = buildFullReportHTMLMarkup(format, userDefinedName);

  if (format === "html") {
    downloadBlob(fullReportHTML, `${userDefinedName}.html`, "text/html");
  } else if (format === "doc") {
    const wordDocumentString = `
            <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
            <head><meta charset='utf-8'><title>${userDefinedName}</title></head>
            <body>${fullReportHTML}</body>
            </html>`;
    downloadBlob(
      wordDocumentString,
      `${userDefinedName}.doc`,
      "application/msword",
    );
  } else if (format === "pdf") {
    const printWindow = window.open("", "_blank");
    printWindow.document.write(fullReportHTML);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 500);
  }
});

function downloadBlob(content, fileName, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function bootstrapTrackerAppEngine() {
  toggleLoading(true);
  DOM.inspectionDate.value = new Date().toISOString().split("T")[0];
  updateClockTimestamp();

  structuralTemplatesCache = await StorageEngine.getTemplates();
  historicalLogsCache = await StorageEngine.getHistory();

  rehydrateTemplateDropdownList();
  organizeAndRenderHierarchicalTable();
  toggleLoading(false);
}

bootstrapTrackerAppEngine();
