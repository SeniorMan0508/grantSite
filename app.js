/**
 * Public portal controller for Ayomide Grant Initiative.
 * Depends on store.js (GRANT_CONFIG, STORAGE_KEYS, GrantStore).
 */
document.addEventListener("DOMContentLoaded", () => {
  applyConfig();
  initMobileMenu();
  initHeroAmbientVideo();
  initCountdown();
  initCommitteeMemo();
  initTrackLinks();
  initApplications();
  initStatusLookup();
});

function initHeroAmbientVideo() {
  const canvas = document.getElementById("hero-ambient-canvas");
  if (!canvas) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const motes = [];
  const count = 34;

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = Math.max(1, Math.floor(rect.width));
    canvas.height = Math.max(1, Math.floor(rect.height));
  }

  resize();
  window.addEventListener("resize", resize);

  for (let i = 0; i < count; i++) {
    motes.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1.5 + Math.random() * 3.5,
      vx: (Math.random() - 0.5) * 0.35,
      vy: -(0.18 + Math.random() * 0.45),
      alpha: 0.14 + Math.random() * 0.32
    });
  }

  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const m of motes) {
      m.x += m.vx;
      m.y += m.vy;

      if (m.y < -10) {
        m.y = canvas.height + 10;
        m.x = Math.random() * canvas.width;
      }
      if (m.x < -10) m.x = canvas.width + 10;
      if (m.x > canvas.width + 10) m.x = -10;

      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(244, 206, 116, ${m.alpha})`;
      ctx.fill();
    }

    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);
}

function initMobileMenu() {
  const btn = document.getElementById("mobile-menu-btn");
  const drawer = document.getElementById("mobile-nav-drawer");
  if (!btn || !drawer) return;

  btn.addEventListener("click", () => {
    const isOpen = btn.getAttribute("aria-expanded") === "true";
    const next = !isOpen;
    btn.setAttribute("aria-expanded", String(next));
    drawer.hidden = !next;
  });

  drawer.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      btn.setAttribute("aria-expanded", "false");
      drawer.hidden = true;
    });
  });
}

function applyConfig() {
  const brandEl = document.getElementById("brand-name");
  const certOrgEl = document.getElementById("cert-org");
  const hostEl = document.getElementById("host-name");
  const footerBrandEl = document.getElementById("footer-brand");
  const yearEl = document.getElementById("footer-year");

  if (brandEl) brandEl.textContent = GRANT_CONFIG.brandName;
  if (certOrgEl) certOrgEl.textContent = GRANT_CONFIG.brandName;
  if (hostEl) hostEl.textContent = GRANT_CONFIG.hostName;
  if (footerBrandEl) footerBrandEl.textContent = GRANT_CONFIG.brandName;
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
}

/* ---------------- Cycle Deadline Countdown ---------------- */
function initCountdown() {
  let savedEnd = Number(localStorage.getItem(STORAGE_KEYS.endTime));
  const now = Date.now();

  if (!savedEnd || Number.isNaN(savedEnd) || savedEnd <= now) {
    savedEnd = now + GRANT_CONFIG.countdownHours * 60 * 60 * 1000;
    localStorage.setItem(STORAGE_KEYS.endTime, String(savedEnd));
  }

  const daysEl = document.getElementById("cd-days");
  const hoursEl = document.getElementById("cd-hours");
  const minsEl = document.getElementById("cd-mins");
  const secsEl = document.getElementById("cd-secs");
  const headerEl = document.getElementById("header-timer");

  const pad = (n) => String(Math.max(0, n)).padStart(2, "0");

  function tick() {
    const diff = Math.max(0, savedEnd - Date.now());
    const totalSeconds = Math.floor(diff / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;

    if (daysEl) daysEl.textContent = pad(days);
    if (hoursEl) hoursEl.textContent = pad(hours);
    if (minsEl) minsEl.textContent = pad(mins);
    if (secsEl) secsEl.textContent = pad(secs);

    const totalHours = days * 24 + hours;
    if (headerEl) headerEl.textContent = `${pad(totalHours)}:${pad(mins)}:${pad(secs)}`;
  }

  tick();
  setInterval(tick, 1000);
}

/* ---------------- Interactive Programme Notes ---------------- */
function initCommitteeMemo() {
  const memoBox = document.getElementById("memo-box");
  const clueEl = document.getElementById("mystery-clue");
  if (!memoBox || !clueEl) return;

  let memoIndex = 0;

  const cycleMemo = () => {
    clueEl.textContent = GRANT_CONFIG.memos[memoIndex];
    memoIndex = (memoIndex + 1) % GRANT_CONFIG.memos.length;

    memoBox.classList.remove("shaking");
    void memoBox.offsetWidth;
    memoBox.classList.add("shaking");
  };

  memoBox.addEventListener("click", cycleMemo);
  memoBox.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      cycleMemo();
    }
  });
}

/* ---------------- Track Pre-Selection from Cards ---------------- */
function initTrackLinks() {
  const trackLinks = document.querySelectorAll(".track-link");
  const trackValues = [
    "Individual & Family Relief",
    "Opportunity & Livelihood",
    "Community Organisation"
  ];

  trackLinks.forEach((link, idx) => {
    link.addEventListener("click", () => {
      const targetVal = trackValues[idx];
      if (!targetVal) return;
      const radio = document.querySelector(`input[name="vibe"][value="${targetVal}"]`);
      if (radio) radio.checked = true;
    });
  });
}

/* ---------------- Applications, Pending State & Live Sync ---------------- */
let activeTicketId = "";

function formatStatusLabel(status) {
  if (status === "accepted") return "Accepted";
  if (status === "declined") return "Not Selected";
  return "Pending";
}

function renderCertificateNotice(record, celebrateOnAccept = false) {
  const form = document.getElementById("grant-form");
  const certReveal = document.getElementById("ticket-reveal");
  const banner = document.getElementById("cert-status-banner");
  const footerStatus = document.getElementById("cert-footer-status");
  const docTypeEl = document.getElementById("cert-doc-type");
  const certBox = document.getElementById("grant-certificate");

  if (!record || !certReveal || !form) return;

  const prevStatus = certBox ? certBox.dataset.status : "";
  if (certBox) certBox.dataset.status = record.status;

  document.getElementById("ticket-id").textContent = record.id;
  const userEl = document.getElementById("ticket-username");
  if (userEl) userEl.textContent = record.username ? `@${record.username}` : "Registered";
  document.getElementById("ticket-name").textContent = record.name;
  document.getElementById("ticket-location").textContent = record.country || record.location;
  const typeEl = document.getElementById("ticket-type");
  if (typeEl) typeEl.textContent = record.applicantType || "Individual";
  document.getElementById("ticket-vibe").textContent = record.vibe;
  const amountEl = document.getElementById("ticket-amount");
  if (amountEl) amountEl.textContent = record.amountRequested || "Under review";

  const dateSource = record.reviewedAt || record.submittedAt;
  document.getElementById("ticket-date").textContent = `${
    record.reviewedAt ? "Updated" : "Submitted"
  } ${new Date(dateSource).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  })}`;

  if (banner) {
    banner.className = "cert-status";
    if (record.status === "accepted") {
      banner.classList.add("status-accepted");
      banner.textContent = "Approved by Admin • Status: Accepted";
    } else if (record.status === "declined") {
      banner.classList.add("status-declined");
      banner.textContent = "Review Complete • Status: Not Selected";
    } else {
      banner.classList.add("status-pending");
      banner.textContent = "Application Submitted • Status: Pending";
    }
  }

  if (docTypeEl) {
    docTypeEl.textContent =
      record.status === "accepted"
        ? "Official Charitable Grant Approval Notice"
        : record.status === "declined"
          ? "Application Status Update"
          : "Application Received";
  }

  if (footerStatus) {
    footerStatus.textContent =
      record.status === "accepted"
        ? "Accepted (Approved)"
        : record.status === "declined"
          ? "Not Selected"
          : "Pending Eligibility & Documentation Review";
  }

  const secretEl = document.getElementById("ticket-secret");
  if (secretEl) {
    secretEl.textContent = "";
    if (record.status === "accepted") {
      const p = document.createElement("p");
      p.textContent = record.adminNote
        ? `${GRANT_CONFIG.acceptedMessage} Officer Note: ${record.adminNote}`
        : GRANT_CONFIG.acceptedMessage;
      secretEl.appendChild(p);
    } else if (record.status === "declined") {
      const p = document.createElement("p");
      p.textContent = record.adminNote
        ? `${GRANT_CONFIG.declinedMessage} Officer Note: ${record.adminNote}`
        : GRANT_CONFIG.declinedMessage;
      secretEl.appendChild(p);
    } else {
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
        secretEl.appendChild(p);
      }
    }
  }

  form.hidden = true;
  certReveal.hidden = false;

  if (celebrateOnAccept && record.status === "accepted" && prevStatus !== "accepted") {
    launchConfetti(90);
  }
}

async function initApplications() {
  const form = document.getElementById("grant-form");
  const errorEl = document.getElementById("form-error");
  const certReveal = document.getElementById("ticket-reveal");
  const recentList = document.getElementById("recent-list");
  const entryCountEl = document.getElementById("entry-count");
  const copyBtn = document.getElementById("copy-ticket-btn");
  const anotherBtn = document.getElementById("another-entry-btn");

  async function renderLedger() {
    try {
      const summary = await GrantStore.getPublicSummary();
      if (entryCountEl) {
        entryCountEl.textContent = Number(summary.total || 0).toLocaleString();
      }

      if (!recentList) return;
      recentList.textContent = "";

      const recent = summary.recent || [];
      if (recent.length === 0) {
        const emptyLi = document.createElement("li");
        emptyLi.textContent = "No applications logged yet.";
        recentList.appendChild(emptyLi);
        return;
      }

      for (const item of recent) {
        const li = document.createElement("li");

        const left = document.createElement("span");
        const nameStrong = document.createElement("strong");
        nameStrong.textContent = item.name;
        left.appendChild(nameStrong);
        left.appendChild(document.createTextNode(` • ${item.location}`));

        const statusBadge = document.createElement("span");
        statusBadge.className = `status-pill status-${item.status}`;
        statusBadge.textContent = formatStatusLabel(item.status);

        li.appendChild(left);
        li.appendChild(statusBadge);
        recentList.appendChild(li);
      }
    } catch {
      // Ignore transient network errors
    }
  }

  await renderLedger();

  try {
    const lastId = sessionStorage.getItem(STORAGE_KEYS.lastTicketId);
    if (lastId) {
      const existing = await GrantStore.findByQuery(lastId);
      if (existing) {
        activeTicketId = existing.id;
        renderCertificateNotice(existing, false);
      }
    }
  } catch {
    // Ignore storage access errors
  }

  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (errorEl) errorEl.hidden = true;

      const name = document.getElementById("entrant-name").value.trim();
      const country = document.getElementById("entrant-country").value.trim();
      const email = document.getElementById("entrant-email").value.trim();
      const phone = document.getElementById("entrant-phone").value.trim();
      const usernameEl = document.getElementById("entrant-username");
      const passwordEl = document.getElementById("entrant-password");
      const username = usernameEl ? usernameEl.value.trim() : "";
      const password = passwordEl ? passwordEl.value : "";
      const officePhoneEl = document.getElementById("entrant-office-phone");
      const homePhoneEl = document.getElementById("entrant-home-phone");
      const officePhone = officePhoneEl ? officePhoneEl.value.trim() : "";
      const homePhone = homePhoneEl ? homePhoneEl.value.trim() : "";
      const applicantType = document.getElementById("entrant-type").value;
      const amountRequested = document.getElementById("entrant-amount").value.trim();
      const note = document.getElementById("entrant-note").value.trim();
      const supportingDetails = document.getElementById("entrant-support").value.trim();
      const ageConfirmed = document.getElementById("entrant-age").checked;
      const declarationEl = document.getElementById("confirm-declaration");
      const trackInput = form.querySelector('input[name="vibe"]:checked');
      const vibe = trackInput ? trackInput.value : "Individual & Family Relief";
      const prefInput = form.querySelector('input[name="preferredContact"]:checked');
      const preferredContact = prefInput ? prefInput.value : "Email";
      const photo = window.selectedApplicantPhoto || { name: "", mime: "", dataUrl: "" };
      const doc = window.selectedSupportingDoc || { name: "", mime: "", dataUrl: "" };
      const whyApplyingEl = document.getElementById("entrant-why");
      const improveEl = document.getElementById("entrant-improve");
      const estimatedEl = document.getElementById("entrant-estimated");
      const howUsedEl = document.getElementById("entrant-how-used");
      const prevAidInput = form.querySelector('input[name="receivedAssistanceBefore"]:checked');
      const whyApplying = whyApplyingEl ? whyApplyingEl.value.trim() : "";
      const improveSituation = improveEl ? improveEl.value.trim() : "";
      const estimatedAmount = estimatedEl ? estimatedEl.value.trim() : "";
      const howMoneyUsed = howUsedEl ? howUsedEl.value.trim() : "";
      const receivedAssistanceBefore = prevAidInput ? prevAidInput.value : "No";

      if (!name || !country || !email || !phone || !amountRequested || !note || !ageConfirmed) {
        if (errorEl) {
          errorEl.textContent = "Please complete all required fields from Step 2 before submitting.";
          errorEl.hidden = false;
        }
        return;
      }

      if (declarationEl && !declarationEl.checked) {
        if (errorEl) {
          errorEl.textContent = "Please tick the confirmation declaration before submitting.";
          errorEl.hidden = false;
        }
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      try {
        const created = await GrantStore.addApplication({
          username,
          password,
          name,
          location: country,
          country,
          email,
          phone,
          officePhone,
          homePhone,
          ageConfirmed,
          applicantType,
          vibe,
          amountRequested,
          note,
          supportingDetails,
          preferredContact,
          photoName: photo.name || "",
          photoMime: photo.mime || "",
          photoData: photo.dataUrl || "",
          whyApplying,
          improveSituation,
          estimatedAmount,
          receivedAssistanceBefore,
          howMoneyUsed,
          supportingDocName: doc.name || "",
          supportingDocMime: doc.mime || "",
          supportingDocData: doc.dataUrl || ""
        });
        activeTicketId = created.id;
        if (typeof window.clearApplicantPhoto === "function") {
          window.clearApplicantPhoto();
        }
        if (typeof window.clearSupportingDoc === "function") {
          window.clearSupportingDoc();
        }
        await renderLedger();
        renderCertificateNotice(created, false);
      } catch (err) {
        if (errorEl) {
          errorEl.textContent = err.message || "Could not submit application. Please try again.";
          errorEl.hidden = false;
        }
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      if (!activeTicketId) return;
      const original = copyBtn.textContent;
      try {
        await navigator.clipboard.writeText(activeTicketId);
        copyBtn.textContent = `Copied ${activeTicketId}`;
      } catch {
        copyBtn.textContent = `Ref: ${activeTicketId}`;
      }
      setTimeout(() => {
        copyBtn.textContent = original;
      }, 2200);
    });
  }

  if (anotherBtn && form && certReveal) {
    anotherBtn.addEventListener("click", () => {
      activeTicketId = "";
      try {
        sessionStorage.removeItem(STORAGE_KEYS.lastTicketId);
      } catch {
        // Ignore
      }
      form.reset();
      if (typeof window.clearApplicantPhoto === "function") {
        window.clearApplicantPhoto();
      }
      if (typeof window.clearSupportingDoc === "function") {
        window.clearSupportingDoc();
      }
      certReveal.hidden = true;
      form.hidden = false;
      if (typeof window.setApplyWizardStep === "function") {
        window.setApplyWizardStep(2);
      }
    });
  }

  const refreshActive = async () => {
    await renderLedger();
    if (activeTicketId) {
      try {
        const updated = await GrantStore.findByQuery(activeTicketId);
        if (updated) {
          renderCertificateNotice(updated, true);
        }
      } catch {
        // Ignore
      }
    }
  };

  GrantStore.subscribe(refreshActive);

  // Poll gently while an application notice is open so approvals update even across separate sessions
  if (GrantStore.isServerMode()) {
    setInterval(() => {
      if (activeTicketId) {
        refreshActive();
      }
    }, 6000);
  }
}

/* ---------------- Applicant Status Lookup ---------------- */
function initStatusLookup() {
  const lookupForm = document.getElementById("status-lookup-form");
  const input = document.getElementById("lookup-query");
  const resultEl = document.getElementById("lookup-result");
  if (!lookupForm || !input || !resultEl) return;

  async function showLookup(query) {
    try {
      const match = await GrantStore.findByQuery(query);
      resultEl.hidden = false;
      resultEl.textContent = "";

      if (!match) {
        resultEl.className = "lookup-result lookup-empty";
        resultEl.textContent = "No application found matching that Reference ID or contact.";
        return;
      }

      resultEl.className = `lookup-result lookup-${match.status}`;

      const header = document.createElement("div");
      header.className = "lookup-row";

      const nameEl = document.createElement("strong");
      nameEl.textContent = `${match.name} (${match.id})`;

      const badge = document.createElement("span");
      badge.className = `status-pill status-${match.status}`;
      badge.textContent = formatStatusLabel(match.status);

      header.appendChild(nameEl);
      header.appendChild(badge);

      const copy = document.createElement("p");
      copy.className = "lookup-msg";
      if (match.status === "accepted") {
        copy.textContent = match.adminNote
          ? `Approved! Officer note: ${match.adminNote}`
          : GRANT_CONFIG.acceptedMessage;
      } else if (match.status === "declined") {
        copy.textContent = match.adminNote
          ? `Decision note: ${match.adminNote}`
          : GRANT_CONFIG.declinedMessage;
      } else {
        copy.textContent = GRANT_CONFIG.pendingMessage;
      }

      resultEl.appendChild(header);
      resultEl.appendChild(copy);
    } catch (err) {
      resultEl.hidden = false;
      resultEl.className = "lookup-result lookup-empty";
      resultEl.textContent = err.message || "Unable to look up status right now.";
    }
  }

  lookupForm.addEventListener("submit", (event) => {
    event.preventDefault();
    showLookup(input.value);
  });

  GrantStore.subscribe(() => {
    if (!resultEl.hidden && input.value.trim()) {
      showLookup(input.value);
    }
  });
}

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
