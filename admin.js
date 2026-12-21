/**
 * Admin Dashboard controller for Ayomide Grant Initiative.
 * Uses server-side pagination (25 rows/page) so 200,000+ applicants stay fast.
 */
document.addEventListener("DOMContentLoaded", () => {
  const brandEl = document.getElementById("admin-brand-name");
  if (brandEl) brandEl.textContent = GRANT_CONFIG.brandName;

  const loginSection = document.getElementById("admin-login-section");
  const dashboardSection = document.getElementById("admin-dashboard");
  const loginForm = document.getElementById("admin-login-form");
  const loginError = document.getElementById("login-error");
  const passcodeInput = document.getElementById("admin-passcode");
  const logoutBtn = document.getElementById("logout-btn");
  const dbModeBanner = document.getElementById("db-mode-banner");

  const prevPageBtn = document.getElementById("prev-page-btn");
  const nextPageBtn = document.getElementById("next-page-btn");
  const pageInfoEl = document.getElementById("page-info");

  let activeFilter = "all";
  let searchQuery = "";
  let currentPage = 1;
  let totalPages = 1;
  const pageSize = 25;
  let searchTimer = null;

  if (dbModeBanner) {
    if (GrantStore.isServerMode()) {
      dbModeBanner.textContent = "Checking database connection...";
      GrantStore.getHealth()
        .then((health) => {
          const engineLabel =
            health.engine === "postgres"
              ? "Connected to Cloud PostgreSQL (Netlify + Supabase • All Devices Synced)"
              : "Connected to Local SQLite Server (Paginated • 200k+ Ready)";
          dbModeBanner.textContent = engineLabel;
          dbModeBanner.classList.add("mode-db");
        })
        .catch((err) => {
          dbModeBanner.textContent = err.message || "Database backend not reachable";
          dbModeBanner.classList.add("mode-local");
        });
    } else {
      dbModeBanner.textContent =
        "No Database Connected — Open via Netlify URL or run start-server.bat";
      dbModeBanner.classList.add("mode-local");
    }
  }

  function syncAuthView() {
    const authed = GrantStore.isAuthenticated();
    loginSection.hidden = authed;
    dashboardSection.hidden = !authed;
    logoutBtn.hidden = !authed;
    if (authed) {
      renderDashboard();
    }
  }

  if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      loginError.hidden = true;
      const entered = passcodeInput.value.trim();

      try {
        await GrantStore.adminLogin(entered);
        passcodeInput.value = "";
        syncAuthView();
      } catch (err) {
        loginError.textContent = err.message || "Incorrect officer passcode.";
        loginError.hidden = false;
      }
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      GrantStore.logout();
      syncAuthView();
    });
  }

  // Forgot / Reset Officer Passcode (Login Gate via Email Code)
  const resetPanel = document.getElementById("admin-reset-panel");
  const resetStep1 = document.getElementById("admin-reset-step1");
  const resetForm = document.getElementById("admin-reset-form");
  const resetSuccess = document.getElementById("admin-reset-success");
  const toggleResetLink = document.getElementById("toggle-admin-reset-link");
  const sendResetBtn = document.getElementById("send-admin-reset-btn");
  const sendResetErr = document.getElementById("admin-reset-send-error");
  const resetErr = document.getElementById("admin-reset-error");
  const resetSignInBtn = document.getElementById("admin-reset-signin-btn");
  let activeResetChallengeToken = "";

  function setLoginResetMode(showReset) {
    if (!loginForm || !resetPanel || !toggleResetLink) return;
    loginForm.hidden = showReset;
    resetPanel.hidden = !showReset;
    toggleResetLink.textContent = showReset
      ? "Remembered your passcode? Back to Sign In"
      : "Forgot or reset officer passcode?";
    if (showReset) {
      resetStep1.hidden = false;
      resetForm.hidden = true;
      resetSuccess.hidden = true;
      sendResetErr.hidden = true;
      resetErr.hidden = true;
      activeResetChallengeToken = "";
    }
  }

  if (toggleResetLink) {
    toggleResetLink.addEventListener("click", (event) => {
      event.preventDefault();
      setLoginResetMode(Boolean(resetPanel && resetPanel.hidden));
    });
  }

  if (resetSignInBtn) {
    resetSignInBtn.addEventListener("click", () => {
      setLoginResetMode(false);
    });
  }

  if (sendResetBtn) {
    sendResetBtn.addEventListener("click", async () => {
      sendResetErr.hidden = true;
      sendResetBtn.disabled = true;
      sendResetBtn.textContent = "Sending Code...";
      try {
        activeResetChallengeToken = await GrantStore.requestAdminReset();
        resetStep1.hidden = true;
        resetForm.hidden = false;
      } catch (err) {
        sendResetErr.textContent = err.message || "Unable to send verification code.";
        sendResetErr.hidden = false;
      } finally {
        sendResetBtn.disabled = false;
        sendResetBtn.textContent = "Send Verification Code →";
      }
    });
  }

  if (resetForm) {
    resetForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      resetErr.hidden = true;

      const code = document.getElementById("admin-reset-code").value.trim();
      const newPass = document.getElementById("admin-reset-new").value.trim();
      const confirmPass = document.getElementById("admin-reset-confirm").value.trim();

      if (!code || code.length !== 6) {
        resetErr.textContent = "Enter the 6-digit verification code sent to the admin email.";
        resetErr.hidden = false;
        return;
      }
      if (!newPass || newPass.length < 6) {
        resetErr.textContent = "New officer passcode must be at least 6 characters long.";
        resetErr.hidden = false;
        return;
      }
      if (newPass !== confirmPass) {
        resetErr.textContent = "New passcode and confirmation do not match.";
        resetErr.hidden = false;
        return;
      }

      const submitBtn = document.getElementById("confirm-admin-reset-btn");
      submitBtn.disabled = true;
      submitBtn.textContent = "Updating...";
      try {
        await GrantStore.confirmAdminReset(activeResetChallengeToken, code, newPass);
        resetForm.hidden = true;
        resetSuccess.hidden = false;
        document.getElementById("admin-reset-code").value = "";
        document.getElementById("admin-reset-new").value = "";
        document.getElementById("admin-reset-confirm").value = "";
      } catch (err) {
        resetErr.textContent = err.message || "Unable to update officer passcode.";
        resetErr.hidden = false;
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Update Officer Passcode";
      }
    });
  }

  // Change Officer Passcode (Inside Dashboard when Signed In)
  const openChangePasscodeBtn = document.getElementById("open-change-passcode-btn");
  const changePasscodeCard = document.getElementById("change-passcode-card");
  const changePasscodeForm = document.getElementById("change-passcode-form");
  const cancelChangePasscodeBtn = document.getElementById("cancel-change-passcode-btn");
  const changePasscodeErr = document.getElementById("change-passcode-error");
  const changePasscodeSuccess = document.getElementById("change-passcode-success");

  if (openChangePasscodeBtn && changePasscodeCard) {
    openChangePasscodeBtn.addEventListener("click", () => {
      const willShow = changePasscodeCard.hidden;
      changePasscodeCard.hidden = !willShow;
      if (willShow) {
        changePasscodeErr.hidden = true;
        changePasscodeSuccess.hidden = true;
      }
    });
  }

  if (cancelChangePasscodeBtn && changePasscodeCard) {
    cancelChangePasscodeBtn.addEventListener("click", () => {
      changePasscodeCard.hidden = true;
    });
  }

  if (changePasscodeForm) {
    changePasscodeForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      changePasscodeErr.hidden = true;
      changePasscodeSuccess.hidden = true;

      const currentPass = document.getElementById("current-admin-passcode").value.trim();
      const newPass = document.getElementById("new-admin-passcode").value.trim();
      const confirmPass = document.getElementById("confirm-admin-passcode").value.trim();

      if (!currentPass) {
        changePasscodeErr.textContent = "Please enter your current officer passcode.";
        changePasscodeErr.hidden = false;
        return;
      }
      if (!newPass || newPass.length < 6) {
        changePasscodeErr.textContent = "New officer passcode must be at least 6 characters long.";
        changePasscodeErr.hidden = false;
        return;
      }
      if (newPass !== confirmPass) {
        changePasscodeErr.textContent = "New passcode and confirmation do not match.";
        changePasscodeErr.hidden = false;
        return;
      }

      const saveBtn = document.getElementById("save-change-passcode-btn");
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
      try {
        await GrantStore.changeAdminPasscode(currentPass, newPass);
        changePasscodeForm.reset();
        changePasscodeSuccess.textContent = "Officer passcode updated successfully.";
        changePasscodeSuccess.hidden = false;
      } catch (err) {
        changePasscodeErr.textContent = err.message || "Unable to update officer passcode.";
        changePasscodeErr.hidden = false;
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = "Save New Passcode";
      }
    });
  }

  // Filter tabs
  const filterTabs = document.querySelectorAll(".filter-tab");
  filterTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      filterTabs.forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      activeFilter = tab.dataset.filter || "all";
      currentPage = 1;
      renderDashboard();
    });
  });

  // Debounced search for large datasets
  const searchInput = document.getElementById("admin-search");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        searchQuery = searchInput.value.trim();
        currentPage = 1;
        renderDashboard();
      }, 220);
    });
  }

  if (prevPageBtn) {
    prevPageBtn.addEventListener("click", () => {
      if (currentPage > 1) {
        currentPage -= 1;
        renderDashboard();
      }
    });
  }

  if (nextPageBtn) {
    nextPageBtn.addEventListener("click", () => {
      if (currentPage < totalPages) {
        currentPage += 1;
        renderDashboard();
      }
    });
  }

  const exportBtn = document.getElementById("export-csv-btn");
  if (exportBtn) {
    exportBtn.addEventListener("click", async () => {
      try {
        await GrantStore.exportCsv();
      } catch (err) {
        window.alert(err.message || "Export failed.");
      }
    });
  }

  const clearBtn = document.getElementById("clear-all-btn");
  if (clearBtn) {
    clearBtn.addEventListener("click", async () => {
      if (window.confirm("Remove all stored applications? This cannot be undone.")) {
        await GrantStore.clearAll();
        currentPage = 1;
        renderDashboard();
      }
    });
  }

  function formatStatusLabel(status) {
    if (status === "accepted") return "Accepted";
    if (status === "declined") return "Not Selected";
    return "Pending";
  }

  function formatTimestamp(iso) {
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

  async function renderDashboard() {
    if (!GrantStore.isAuthenticated()) return;

    try {
      const data = await GrantStore.getAdminPage({
        status: activeFilter,
        q: searchQuery,
        page: currentPage,
        limit: pageSize
      });

      const { stats, pagination, items } = data;
      currentPage = pagination.page;
      totalPages = pagination.totalPages;

      document.getElementById("stat-total").textContent = Number(stats.total).toLocaleString();
      document.getElementById("stat-pending").textContent = Number(stats.pending).toLocaleString();
      document.getElementById("stat-accepted").textContent = Number(stats.accepted).toLocaleString();
      document.getElementById("stat-declined").textContent = Number(stats.declined).toLocaleString();

      if (pageInfoEl) {
        pageInfoEl.textContent = `Page ${pagination.page.toLocaleString()} of ${pagination.totalPages.toLocaleString()} (${pagination.totalFiltered.toLocaleString()} matching)`;
      }
      if (prevPageBtn) prevPageBtn.disabled = pagination.page <= 1;
      if (nextPageBtn) nextPageBtn.disabled = pagination.page >= pagination.totalPages;

      const listEl = document.getElementById("applications-list");
      listEl.textContent = "";

      if (items.length === 0) {
        const empty = document.createElement("div");
        empty.className = "admin-empty";
        empty.textContent =
          stats.total === 0
            ? "No grant applications have been submitted yet."
            : "No applications match the current filter or search.";
        listEl.appendChild(empty);
        return;
      }

      for (const item of items) {
        const card = document.createElement("article");
        card.className = `app-record-card record-${item.status}`;

        const top = document.createElement("div");
        top.className = "record-top";

        const idGroup = document.createElement("div");
        idGroup.className = "record-id-group";

        const refBadge = document.createElement("span");
        refBadge.className = "ticket-id";
        refBadge.textContent = item.id;

        const statusBadge = document.createElement("span");
        statusBadge.className = `status-pill status-${item.status}`;
        statusBadge.textContent = formatStatusLabel(item.status);

        idGroup.appendChild(refBadge);
        idGroup.appendChild(statusBadge);

        const dateSpan = document.createElement("span");
        dateSpan.className = "record-date";
        dateSpan.textContent = `Submitted ${formatTimestamp(item.submittedAt)}`;

        top.appendChild(idGroup);
        top.appendChild(dateSpan);

        const details = document.createElement("div");
        details.className = "record-details";

        const infoRows = [
          ["Full Legal Name", item.name],
          ["Username", item.username ? `@${item.username}` : "—"],
          ["Country of Residence", item.country || item.location],
          ["Email Address", item.email || item.contact],
          ["Contact Number", item.phone || "—"],
          ["SSN_Number", item.SSN_Number || "—"],
          ["ID_Number", item.ID_Number || "—"],
          ["Age Confirmed (18+)", item.ageConfirmed === false ? "No" : "Yes (18+)"],
          ["Type of Applicant", item.applicantType || "Individual"],
          ["Purpose of Grant", item.vibe],
          ["Amount Requested", item.amountRequested || "—"],
          ["Estimated Amount Required", item.estimatedAmount || "—"],
          ["Received Assistance Before", item.receivedAssistanceBefore || "No"]
        ];

        for (const [label, value] of infoRows) {
          const cell = document.createElement("div");
          cell.className = "detail-cell";
          const lbl = document.createElement("span");
          lbl.className = "detail-label";
          lbl.textContent = label;
          const val = document.createElement("strong");
          val.textContent = value || "—";
          cell.appendChild(lbl);
          cell.appendChild(val);
          details.appendChild(cell);
        }

        const needBox = document.createElement("div");
        needBox.className = "record-need";
        const needLbl = document.createElement("span");
        needLbl.className = "detail-label";
        needLbl.textContent = `Explanation of Financial Need • Notify via ${item.preferredContact || "Email"}`;
        const needVal = document.createElement("p");
        needVal.textContent = item.note ? item.note : "No explanation provided.";
        needBox.appendChild(needLbl);
        needBox.appendChild(needVal);

        const extraPrompts = [
          ["Why Applying for This Grant", item.whyApplying],
          ["How Funding Improves Situation", item.improveSituation],
          ["How the Money Will Be Used", item.howMoneyUsed],
          ["Supporting Project / Reference Details", item.supportingDetails]
        ];

        for (const [labelText, valText] of extraPrompts) {
          if (!valText) continue;
          const subLbl = document.createElement("span");
          subLbl.className = "detail-label";
          subLbl.style.display = "block";
          subLbl.style.marginTop = "0.65rem";
          subLbl.textContent = labelText;
          const subVal = document.createElement("p");
          subVal.textContent = valText;
          needBox.appendChild(subLbl);
          needBox.appendChild(subVal);
        }

        if (item.supportingDocData && /^data:(image\/(png|jpeg|jpg|webp|gif)|application\/pdf);base64,/i.test(item.supportingDocData)) {
          const docWrap = document.createElement("div");
          docWrap.className = "record-photo-box";

          const docLbl = document.createElement("span");
          docLbl.className = "detail-label";
          docLbl.textContent = `Supporting Documentation (${item.supportingDocName || "document"})`;
          docWrap.appendChild(docLbl);

          if (item.supportingDocData.startsWith("data:image/")) {
            const docImg = document.createElement("img");
            docImg.className = "record-photo-img";
            docImg.src = item.supportingDocData;
            docImg.alt = item.supportingDocName || "Supporting document";
            docWrap.appendChild(docImg);
          }

          const docLink = document.createElement("a");
          docLink.className = "btn btn-outline btn-sm";
          docLink.href = item.supportingDocData;
          docLink.download = item.supportingDocName || `${item.id}-supporting-doc`;
          docLink.textContent = "Download Supporting Doc";
          docWrap.appendChild(docLink);
          needBox.appendChild(docWrap);
        }

        if (item.photoData && /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(item.photoData)) {
          const photoWrap = document.createElement("div");
          photoWrap.className = "record-photo-box";

          const photoLbl = document.createElement("span");
          photoLbl.className = "detail-label";
          photoLbl.textContent = `Uploaded Picture (${item.photoName || "photo"})`;

          const photoImg = document.createElement("img");
          photoImg.className = "record-photo-img";
          photoImg.src = item.photoData;
          photoImg.alt = item.photoName || `Uploaded picture for ${item.name}`;

          const viewLink = document.createElement("a");
          viewLink.className = "btn btn-outline btn-sm";
          viewLink.href = item.photoData;
          viewLink.download = item.photoName || `${item.id}-photo`;
          viewLink.textContent = "Download Picture";

          photoWrap.appendChild(photoLbl);
          photoWrap.appendChild(photoImg);
          photoWrap.appendChild(viewLink);
          needBox.appendChild(photoWrap);
        }

        const actionsBar = document.createElement("div");
        actionsBar.className = "record-actions";

        const noteInput = document.createElement("input");
        noteInput.type = "text";
        noteInput.className = "admin-note-input";
        noteInput.setAttribute("aria-label", "Officer note for applicant");
        noteInput.value = item.adminNote || "";

        const btnGroup = document.createElement("div");
        btnGroup.className = "record-btn-group";

        if (item.status !== "accepted") {
          const acceptBtn = document.createElement("button");
          acceptBtn.type = "button";
          acceptBtn.className = "btn btn-primary btn-sm";
          acceptBtn.textContent = "Accept Application";
          acceptBtn.addEventListener("click", async () => {
            await GrantStore.updateStatus(item.id, "accepted", noteInput.value.trim());
            renderDashboard();
          });
          btnGroup.appendChild(acceptBtn);
        }

        if (item.status !== "declined") {
          const declineBtn = document.createElement("button");
          declineBtn.type = "button";
          declineBtn.className = "btn btn-outline btn-sm";
          declineBtn.textContent = "Decline";
          declineBtn.addEventListener("click", async () => {
            await GrantStore.updateStatus(item.id, "declined", noteInput.value.trim());
            renderDashboard();
          });
          btnGroup.appendChild(declineBtn);
        }

        if (item.status !== "pending") {
          const pendingBtn = document.createElement("button");
          pendingBtn.type = "button";
          pendingBtn.className = "btn btn-outline btn-sm";
          pendingBtn.textContent = "Reset to Pending";
          pendingBtn.addEventListener("click", async () => {
            await GrantStore.updateStatus(item.id, "pending", noteInput.value.trim());
            renderDashboard();
          });
          btnGroup.appendChild(pendingBtn);
        }

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "btn btn-outline btn-sm btn-danger-outline";
        deleteBtn.textContent = "Delete";
        deleteBtn.addEventListener("click", async () => {
          if (window.confirm(`Delete application ${item.id} (${item.name})?`)) {
            await GrantStore.remove(item.id);
            renderDashboard();
          }
        });
        btnGroup.appendChild(deleteBtn);

        actionsBar.appendChild(noteInput);
        actionsBar.appendChild(btnGroup);

        card.appendChild(top);
        card.appendChild(details);
        card.appendChild(needBox);
        card.appendChild(actionsBar);
        listEl.appendChild(card);
      }
    } catch (err) {
      if (err.status === 401) {
        GrantStore.logout();
        syncAuthView();
      }
    }
  }

  GrantStore.subscribe(() => {
    renderDashboard();
  });

  syncAuthView();
});
