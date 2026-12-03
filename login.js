/**
 * Applicant Login & Separate Profile Dashboard controller for login.html.
 * Depends on store.js (GRANT_CONFIG, GrantStore).
 */
document.addEventListener("DOMContentLoaded", () => {
  const brandEl = document.getElementById("login-brand-name");
  const orgEl = document.getElementById("profile-org");
  if (brandEl) brandEl.textContent = GRANT_CONFIG.brandName;
  if (orgEl) orgEl.textContent = GRANT_CONFIG.brandName;

  const loginSection = document.getElementById("applicant-login-section");
  const profileSection = document.getElementById("applicant-profile-section");
  const loginForm = document.getElementById("applicant-login-form");
  const loginError = document.getElementById("applicant-login-error");
  const logoutBtn = document.getElementById("applicant-logout-btn");
  const applyNavBtn = document.getElementById("nav-apply-btn");
  const refreshBtn = document.getElementById("refresh-profile-btn");

  let lastKnownStatus = "";

  function formatStatusLabel(status) {
    if (status === "accepted") return "Accepted";
    if (status === "declined") return "Not Selected";
    return "Pending";
  }

  function formatDate(iso) {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return iso;
    }
  }

  function renderProfile(app) {
    if (!app) return;

    const prev = lastKnownStatus;
    lastKnownStatus = app.status;

    document.getElementById("profile-greeting").textContent = `Welcome, ${app.name}`;
    document.getElementById("profile-ref-id").textContent = app.id;
    document.getElementById("profile-username").textContent = app.username ? `@${app.username}` : "—";
    document.getElementById("profile-submitted-date").textContent = `Submitted ${formatDate(app.submittedAt)}`;
    document.getElementById("profile-updated-date").textContent = app.reviewedAt
      ? `Reviewed ${formatDate(app.reviewedAt)}`
      : `Submitted ${formatDate(app.submittedAt)}`;

    const pill = document.getElementById("profile-status-pill");
    pill.className = `status-pill status-${app.status}`;
    pill.textContent = formatStatusLabel(app.status);

    const titleEl = document.getElementById("profile-notice-title");
    const copyBox = document.getElementById("profile-status-copy");
    const officerNoteEl = document.getElementById("profile-officer-note");
    const noticeCard = document.getElementById("profile-notice-card");
    const detailsCard = document.getElementById("profile-details-card");

    copyBox.textContent = "";
    if (noticeCard) {
      noticeCard.classList.toggle("congrats-card", app.status === "accepted");
    }

    if (app.status === "accepted") {
      if (detailsCard) detailsCard.hidden = true;
      titleEl.textContent = "Official Grant Approval Notice";

      const congratsHeading = document.createElement("h2");
      congratsHeading.className = "congrats-heading";
      congratsHeading.textContent = `Congratulations, ${app.name}!`;
      copyBox.appendChild(congratsHeading);

      const congratsLines = [
        `We are pleased to inform you that your charitable grant application (${app.id}) has been officially reviewed and accepted by the ${GRANT_CONFIG.brandName}.`,
        `This non-repayable grant is awarded to support your request (${app.vibe}) and help create meaningful, lasting positive change.`,
        `Our Grant Distributor Officer will contact you shortly via ${app.preferredContact || "your official contact details"} with the next steps for verified disbursement. As always, there is no fee required to receive an approved grant.`,
        "Wishing you every success and a brighter future ahead!"
      ];

      for (const line of congratsLines) {
        const p = document.createElement("p");
        p.textContent = line;
        copyBox.appendChild(p);
      }

      if (app.adminNote) {
        officerNoteEl.textContent = `Grant Officer Message: ${app.adminNote}`;
        officerNoteEl.hidden = false;
      } else {
        officerNoteEl.hidden = true;
      }

      if (prev !== "accepted") {
        launchConfetti(90);
      }
      return;
    }

    if (detailsCard) detailsCard.hidden = false;

    if (app.status === "declined") {
      titleEl.textContent = "Application Review Complete";
      const p = document.createElement("p");
      p.textContent = GRANT_CONFIG.declinedMessage;
      copyBox.appendChild(p);
    } else {
      titleEl.textContent = "Application Received";
      const lines = [
        "Thank you for submitting your grant application.",
        "Your application has been successfully received and will undergo an eligibility and documentation review.",
        "Please note that submission does not guarantee approval. Any decision will be communicated through the official contact information provided in your application.",
        "There is no fee to apply or receive an approved grant.",
        "Thank you for your interest in our community assistance programme."
      ];
      for (const line of lines) {
        const p = document.createElement("p");
        p.textContent = line;
        copyBox.appendChild(p);
      }
    }

    if (app.adminNote) {
      officerNoteEl.textContent = `Grant Officer Note: ${app.adminNote}`;
      officerNoteEl.hidden = false;
    } else {
      officerNoteEl.hidden = true;
    }

    // Profile fields
    const detailsGrid = document.getElementById("profile-details-grid");
    detailsGrid.textContent = "";
    const fields = [
      ["Full Legal Name", app.name],
      ["Country of Residence", app.country || app.location],
      ["Email Address", app.email || "—"],
      ["Contact Number", app.phone || "—"],
      ["Office Phone Number", app.officePhone || "—"],
      ["Home Phone Number", app.homePhone || "—"],
      ["Type of Applicant", app.applicantType || "Individual"],
      ["Purpose of Grant", app.vibe],
      ["Amount Requested", app.amountRequested || "—"],
      ["Estimated Amount Required", app.estimatedAmount || "—"],
      ["Received Assistance Before", app.receivedAssistanceBefore || "No"],
      ["Notification Preference", app.preferredContact || "Email"]
    ];

    for (const [label, val] of fields) {
      const cell = document.createElement("div");
      cell.className = "detail-cell";
      const lbl = document.createElement("span");
      lbl.className = "detail-label";
      lbl.textContent = label;
      const strong = document.createElement("strong");
      strong.textContent = val || "—";
      cell.appendChild(lbl);
      cell.appendChild(strong);
      detailsGrid.appendChild(cell);
    }

    const narrativeBox = document.getElementById("profile-narrative-box");
    narrativeBox.textContent = "";
    const narratives = [
      ["Explanation of Financial Need", app.note],
      ["Why Applying for This Grant", app.whyApplying],
      ["How Funding Improves Situation", app.improveSituation],
      ["How the Money Will Be Used", app.howMoneyUsed],
      ["Supporting Project / Reference Details", app.supportingDetails]
    ];

    for (const [lblText, valText] of narratives) {
      if (!valText) continue;
      const lbl = document.createElement("span");
      lbl.className = "detail-label";
      lbl.style.display = "block";
      lbl.style.marginTop = narrativeBox.children.length > 0 ? "0.65rem" : "0";
      lbl.textContent = lblText;
      const p = document.createElement("p");
      p.textContent = valText;
      narrativeBox.appendChild(lbl);
      narrativeBox.appendChild(p);
    }

    if (app.photoData && /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(app.photoData)) {
      const pWrap = document.createElement("div");
      pWrap.className = "record-photo-box";
      const pLbl = document.createElement("span");
      pLbl.className = "detail-label";
      pLbl.textContent = `Uploaded Picture (${app.photoName || "photo"})`;
      const pImg = document.createElement("img");
      pImg.className = "record-photo-img";
      pImg.src = app.photoData;
      pImg.alt = app.photoName || "Uploaded picture";
      pWrap.appendChild(pLbl);
      pWrap.appendChild(pImg);
      narrativeBox.appendChild(pWrap);
    }

    if (app.supportingDocData && /^data:(image\/(png|jpeg|jpg|webp|gif)|application\/pdf);base64,/i.test(app.supportingDocData)) {
      const dWrap = document.createElement("div");
      dWrap.className = "record-photo-box";
      const dLbl = document.createElement("span");
      dLbl.className = "detail-label";
      dLbl.textContent = `Supporting Documentation (${app.supportingDocName || "document"})`;
      const dLink = document.createElement("a");
      dLink.className = "btn btn-outline btn-sm";
      dLink.href = app.supportingDocData;
      dLink.download = app.supportingDocName || `${app.id}-supporting-doc`;
      dLink.textContent = "Download Supporting Doc";
      dWrap.appendChild(dLbl);
      dWrap.appendChild(dLink);
      narrativeBox.appendChild(dWrap);
    }

    if (prev && prev !== "accepted" && app.status === "accepted") {
      launchConfetti(85);
    }
  }

  async function syncView() {
    const authed = GrantStore.isApplicantAuthenticated();
    loginSection.hidden = authed;
    profileSection.hidden = !authed;
    logoutBtn.hidden = !authed;
    if (applyNavBtn) applyNavBtn.hidden = authed;

    if (authed) {
      try {
        const app = await GrantStore.getApplicantProfile();
        renderProfile(app);
      } catch {
        GrantStore.applicantLogout();
        lastKnownStatus = "";
        loginSection.hidden = false;
        profileSection.hidden = true;
        logoutBtn.hidden = true;
        if (applyNavBtn) applyNavBtn.hidden = false;
      }
    }
  }

  if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      loginError.hidden = true;

      const username = document.getElementById("login-username").value.trim();
      const password = document.getElementById("login-password").value;

      if (!username || !password) {
        loginError.textContent = "Please enter both your username and password.";
        loginError.hidden = false;
        return;
      }

      try {
        const app = await GrantStore.applicantLogin(username, password);
        document.getElementById("login-password").value = "";
        await syncView();
        renderProfile(app);
      } catch (err) {
        loginError.textContent = err.message || "Invalid username or password.";
        loginError.hidden = false;
      }
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      GrantStore.applicantLogout();
      lastKnownStatus = "";
      syncView();
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener("click", async () => {
      await syncView();
    });
  }

  GrantStore.subscribe(() => {
    if (GrantStore.isApplicantAuthenticated()) {
      syncView();
    }
  });

  if (GrantStore.isServerMode()) {
    setInterval(() => {
      if (GrantStore.isApplicantAuthenticated()) {
        syncView();
      }
    }, 6000);
  }

  syncView();
});

/* ---------------- Celebratory Gold & Emerald Confetti ---------------- */
const confettiParticles = [];
let confettiRunning = false;

function launchConfetti(count = 80) {
  const canvas = document.getElementById("confetti-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = ["#0F3D33", "#C5932C", "#F4CE74", "#166534", "#1E5C4E"];

  for (let i = 0; i < count; i++) {
    confettiParticles.push({
      x: canvas.width * (0.2 + Math.random() * 0.6),
      y: canvas.height * 0.34,
      vx: (Math.random() - 0.5) * 10,
      vy: -(4 + Math.random() * 8.5),
      size: 6 + Math.random() * 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.24,
      alpha: 1
    });
  }

  if (confettiRunning) return;
  confettiRunning = true;

  function frame() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let i = confettiParticles.length - 1; i >= 0; i--) {
      const p = confettiParticles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.32;
      p.vx *= 0.99;
      p.rotation += p.vr;
      p.alpha -= 0.011;

      if (p.alpha <= 0 || p.y > canvas.height + 30) {
        confettiParticles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
      ctx.restore();
    }

    if (confettiParticles.length > 0) {
      requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      confettiRunning = false;
    }
  }

  requestAnimationFrame(frame);
}
