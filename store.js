/**
 * Shared configuration and API client for Ayomide Grant Initiative.
 * All application, login, profile, and admin data is persisted exclusively on the
 * server database (Netlify Functions + Supabase Postgres in production, or server.ps1 + SQLite locally).
 * Zero application records are stored in browser localStorage.
 */
const GRANT_CONFIG = {
  brandName: "Warren Buffett grant distributor officer",
  hostName: "Warren Buffett",
  countdownHours: 48,
  pendingMessage:
    "Thank you for submitting your grant application. Your application has been successfully received and will undergo an eligibility and documentation review. Please note that submission does not guarantee approval. Any decision will be communicated through the official contact information provided in your application. There is no fee to apply or receive an approved grant. Thank you for your interest in our community assistance programme.",
  acceptedMessage:
    "Congratulations! Your charitable grant application has been Accepted by Ayomide Grant Initiative.",
  declinedMessage:
    "Thank you for applying. At this time, your application was not selected for funding in this cycle.",
  memos: [
    "Note #01: Supporting eligible individuals, families, and community organisations with zero repayment.",
    "Note #02: Every submission starts as Pending until reviewed and accepted by the Grant Distributor Officer.",
    "Note #03: Applications are evaluated based on genuine financial need and lasting community impact.",
    "Note #04: Keep your Grant Reference ID and login credentials safe to check your approval status anytime."
  ]
};

const STORAGE_KEYS = {
  endTime: "ayomide_grant_endtime_v1",
  adminToken: "ayomide_grant_admin_token_v1",
  applicantToken: "ayomide_grant_applicant_token_v1",
  lastTicketId: "ayomide_grant_last_id_v1"
};

const channel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("ayomide_grant_channel")
    : null;

const GrantStore = {
  isServerMode() {
    return window.location.protocol === "http:" || window.location.protocol === "https:";
  },

  _requireServer() {
    if (!this.isServerMode()) {
      throw new Error(
        "Database connection required. Please open the hosted site (Netlify) or run start-server.bat locally."
      );
    }
  },

  _notifyTabs() {
    if (channel) {
      channel.postMessage({ type: "UPDATED", timestamp: Date.now() });
    }
  },

  _getAdminPasscode() {
    try {
      return sessionStorage.getItem(STORAGE_KEYS.adminToken) || "";
    } catch {
      return "";
    }
  },

  _setAdminPasscode(passcode) {
    try {
      if (passcode) {
        sessionStorage.setItem(STORAGE_KEYS.adminToken, passcode);
      } else {
        sessionStorage.removeItem(STORAGE_KEYS.adminToken);
      }
    } catch {
      // Ignore storage errors
    }
  },

  isAuthenticated() {
    return Boolean(this._getAdminPasscode());
  },

  logout() {
    this._setAdminPasscode("");
  },

  _getApplicantToken() {
    try {
      return sessionStorage.getItem(STORAGE_KEYS.applicantToken) || "";
    } catch {
      return "";
    }
  },

  _setApplicantToken(token) {
    try {
      if (token) {
        sessionStorage.setItem(STORAGE_KEYS.applicantToken, token);
      } else {
        sessionStorage.removeItem(STORAGE_KEYS.applicantToken);
      }
    } catch {
      // Ignore storage errors
    }
  },

  isApplicantAuthenticated() {
    return Boolean(this._getApplicantToken());
  },

  applicantLogout() {
    this._setApplicantToken("");
  },

  async _fetchJson(url, options = {}) {
    this._requireServer();
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  },

  /* ---------------- Public API ---------------- */
  async getHealth() {
    return this._fetchJson("/api/health");
  },

  async getPublicSummary() {
    return this._fetchJson("/api/public/summary");
  },

  async addApplication(payload) {
    const data = await this._fetchJson("/api/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const created = data.application;
    if (data.token) {
      this._setApplicantToken(data.token);
    }
    try {
      sessionStorage.setItem(STORAGE_KEYS.lastTicketId, created.id);
    } catch {
      // Ignore
    }
    this._notifyTabs();
    return created;
  },

  async findByQuery(query) {
    const q = String(query || "").trim();
    if (!q) return null;
    const data = await this._fetchJson(`/api/applications/status?q=${encodeURIComponent(q)}`);
    return data.found ? data.application : null;
  },

  /* ---------------- Applicant Auth & Profile API ---------------- */
  async applicantLogin(username, password) {
    const trimmedUser = String(username || "").trim();
    const data = await this._fetchJson("/api/applicant/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: trimmedUser, password })
    });
    this._setApplicantToken(data.token);
    return data.application;
  },

  async getApplicantProfile() {
    const token = this._getApplicantToken();
    if (!token) throw new Error("Not signed in.");
    const data = await this._fetchJson("/api/applicant/profile", {
      headers: { Authorization: `Bearer ${token}` }
    });
    return data.application;
  },

  async verifyApplicantReset(username, email, referenceId) {
    const data = await this._fetchJson("/api/applicant/reset-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, email, referenceId })
    });
    return data.resetToken;
  },

  async resetApplicantPassword(resetToken, newPassword) {
    await this._fetchJson("/api/applicant/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resetToken, newPassword })
    });
  },

  /* ---------------- Admin API ---------------- */
  async adminLogin(passcode) {
    const trimmed = String(passcode || "").trim();
    await this._fetchJson("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode: trimmed })
    });
    this._setAdminPasscode(trimmed);
  },

  async requestAdminReset() {
    const data = await this._fetchJson("/api/admin/reset-request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    return data.challengeToken;
  },

  async confirmAdminReset(challengeToken, code, newPasscode) {
    await this._fetchJson("/api/admin/reset-confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        challengeToken,
        code: String(code || "").trim(),
        newPasscode: String(newPasscode || "").trim()
      })
    });
  },

  async changeAdminPasscode(currentPasscode, newPasscode) {
    const trimmedNew = String(newPasscode || "").trim();
    await this._fetchJson("/api/admin/change-passcode", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Passcode": this._getAdminPasscode()
      },
      body: JSON.stringify({
        currentPasscode: String(currentPasscode || "").trim(),
        newPasscode: trimmedNew
      })
    });
    this._setAdminPasscode(trimmedNew);
  },

  async getAdminPage({ status = "all", q = "", page = 1, limit = 25 } = {}) {
    const params = new URLSearchParams({
      status,
      q,
      page: String(page),
      limit: String(limit)
    });
    return this._fetchJson(`/api/admin/applications?${params.toString()}`, {
      headers: { "X-Admin-Passcode": this._getAdminPasscode() }
    });
  },

  async updateStatus(id, status, adminNote) {
    const data = await this._fetchJson(`/api/admin/applications/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Passcode": this._getAdminPasscode()
      },
      body: JSON.stringify({ status, adminNote })
    });
    this._notifyTabs();
    return data.application;
  },

  async remove(id) {
    await this._fetchJson(`/api/admin/applications/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { "X-Admin-Passcode": this._getAdminPasscode() }
    });
    this._notifyTabs();
  },

  async clearAll() {
    await this._fetchJson("/api/admin/applications", {
      method: "DELETE",
      headers: { "X-Admin-Passcode": this._getAdminPasscode() }
    });
    this._notifyTabs();
  },

  async exportCsv() {
    this._requireServer();
    const res = await fetch("/api/admin/export", {
      headers: { "X-Admin-Passcode": this._getAdminPasscode() }
    });
    if (!res.ok) throw new Error("Failed to export CSV.");
    const csvText = await res.text();

    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Warren Buffett-grant-applications-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  subscribe(callback) {
    if (channel) {
      channel.addEventListener("message", (event) => {
        if (event.data && event.data.type === "UPDATED") {
          callback();
        }
      });
    }
  }
};
