import crypto from "node:crypto";

const SUPABASE_URL = (process.env.SUPABASE_URL || "")
  .trim()
  .replace(/\/rest\/v1\/?$/, "")
  .replace(/\/+$/, "");
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const ADMIN_PASSCODE = (process.env.ADMIN_PASSCODE || "").trim();
const TOKEN_SECRET =
  (process.env.TOKEN_SECRET || "").trim() ||
  crypto.createHash("sha256").update(SUPABASE_KEY || "local-dev-fallback").digest("hex");
const ADMIN_NOTIFY_EMAIL = (process.env.ADMIN_NOTIFY_EMAIL || "Blackoutagentt@gmail.com").trim();
const RESEND_API_KEY = (process.env.RESEND_API_KEY || "").trim();
const RESEND_FROM = (process.env.RESEND_FROM || "Grant Initiative <onboarding@resend.dev>").trim();
const BREVO_API_KEY = (process.env.BREVO_API_KEY || "").trim();
const BREVO_SENDER_EMAIL = (process.env.BREVO_SENDER_EMAIL || ADMIN_NOTIFY_EMAIL).trim();

const SELECT_COLS = [
  "reference_id",
  "username",
  "name",
  "location",
  "country",
  "contact",
  "email",
  "phone",
  "SSN_Number",
  "ID_Number",
  "age_confirmed",
  "applicant_type",
  "category",
  "amount_requested",
  "statement",
  "supporting_details",
  "preferred_contact",
  "photo_name",
  "photo_mime",
  "photo_data",
  "why_applying",
  "improve_situation",
  "estimated_amount",
  "received_assistance_before",
  "how_money_used",
  "supporting_doc_name",
  "supporting_doc_mime",
  "supporting_doc_data",
  "status",
  "admin_note",
  "submitted_at",
  "reviewed_at"
].join(",");

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}

function formatRecord(row) {
  return {
    id: row.reference_id,
    username: row.username || "",
    name: row.name,
    location: row.country || row.location,
    country: row.country || row.location,
    contact: row.contact,
    email: row.email || "",
    phone: row.phone || "",
    SSN_Number: row.SSN_Number || "", 
    ID_Number: row.ID_Number || "",
    ageConfirmed: Boolean(row.age_confirmed),
    applicantType: row.applicant_type || "Individual",
    vibe: row.category,
    amountRequested: row.amount_requested || "",
    note: row.statement || "",
    supportingDetails: row.supporting_details || "",
    preferredContact: row.preferred_contact || "Email",
    photoName: row.photo_name || "",
    photoMime: row.photo_mime || "",
    photoData: row.photo_data || "",
    whyApplying: row.why_applying || "",
    improveSituation: row.improve_situation || "",
    estimatedAmount: row.estimated_amount || "",
    receivedAssistanceBefore: row.received_assistance_before || "No",
    howMoneyUsed: row.how_money_used || "",
    supportingDocName: row.supporting_doc_name || "",
    supportingDocMime: row.supporting_doc_mime || "",
    supportingDocData: row.supporting_doc_data || "",
    status: row.status,
    adminNote: row.admin_note || "",
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at || null
  };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("base64");
  const hash = crypto.pbkdf2Sync(password, Buffer.from(salt, "base64"), 100000, 32, "sha256").toString("base64");
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHash) {
  if (!password || !salt || !expectedHash) return false;
  try {
    const actual = crypto.pbkdf2Sync(password, Buffer.from(salt, "base64"), 100000, 32, "sha256");
    const expected = Buffer.from(expectedHash, "base64");
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function signToken(refId, purpose, minutesValid) {
  const exp = Math.floor(Date.now() / 1000) + minutesValid * 60;
  const payload = Buffer.from(JSON.stringify({ ref: refId, purpose, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token, expectedPurpose) {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest();
  const actualSig = Buffer.from(sig, "base64url");
  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (decoded.purpose !== expectedPurpose) return null;
    if (Number(decoded.exp) < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

async function getStoredAdminPasscodeHash() {
  try {
    const { data } = await sbFetch("admin_settings?select=value&key=eq.admin_passcode_hash&limit=1");
    if (!data || data.length === 0 || !data[0].value) return null;
    const parsed = JSON.parse(data[0].value);
    if (parsed && parsed.salt && parsed.hash) return parsed;
    return null;
  } catch (err) {
    // Allow fallback to Netlify env ADMIN_PASSCODE if admin_settings table is not created yet.
    const msg = String(err?.message || "");
    if (err?.code === "PGRST205" || err?.code === "42P01" || err?.status === 404 || msg.includes("admin_settings")) {
      return null;
    }
    throw err;
  }
}

async function saveStoredAdminPasscodeHash(passcode) {
  const { salt, hash } = hashPassword(passcode);
  try {
    await sbFetch("admin_settings?on_conflict=key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        key: "admin_passcode_hash",
        value: JSON.stringify({ salt, hash }),
        updated_at: new Date().toISOString()
      })
    });
  } catch (err) {
    const msg = String(err?.message || "");
    if (err?.code === "PGRST205" || err?.code === "42P01" || msg.includes("Could not find the table")) {
      const setupErr = new Error(
        `Database table 'admin_settings' is missing or not reloaded in Supabase (${err?.code || err?.status || "error"}: ${msg}). Run the admin_settings SQL + NOTIFY pgrst, 'reload schema'; in Supabase SQL Editor.`
      );
      setupErr.status = 500;
      throw setupErr;
    }
    throw err;
  }
}

async function verifyAdminPasscode(candidate) {
  const trimmed = String(candidate || "").trim();
  const stored = await getStoredAdminPasscodeHash();
  if (stored) {
    return {
      configured: true,
      valid: Boolean(trimmed) && verifyPassword(trimmed, stored.salt, stored.hash)
    };
  }
  if (!ADMIN_PASSCODE) {
    return { configured: false, valid: false };
  }
  return {
    configured: true,
    valid: Boolean(trimmed) && trimmed === ADMIN_PASSCODE
  };
}

async function isAdmin(req) {
  const candidate = req.headers.get("x-admin-passcode") || "";
  const { valid } = await verifyAdminPasscode(candidate);
  return valid;
}

function parseContentRangeTotal(headerVal) {
  if (!headerVal) return 0;
  const match = headerVal.match(/\/(\d+)$/);
  return match ? Number(match[1]) : 0;
}

async function readEmailProviderError(res) {
  try {
    const raw = await res.text();
    if (!raw) return "";
    try {
      const parsed = JSON.parse(raw);
      return parsed?.message || parsed?.error || raw;
    } catch {
      return raw;
    }
  } catch {
    return "";
  }
}

async function sendAdminEmail({ subject, text, required = false }) {
  if (!ADMIN_NOTIFY_EMAIL) {
    if (required) {
      const err = new Error("Admin notification email is not configured.");
      err.status = 500;
      throw err;
    }
    return;
  }

  const recipientEmail = ADMIN_NOTIFY_EMAIL.toLowerCase();
  const signal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(4000)
      : undefined;

  if (RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: RESEND_FROM,
        to: [recipientEmail],
        subject,
        text
      }),
      signal
    });
    if (!res.ok) {
      const detail = await readEmailProviderError(res);
      console.error("Resend notification failed:", res.status, detail);
      if (required) {
        const suffix = detail ? `: ${detail}` : "";
        const err = new Error(`Unable to send verification code email (Resend HTTP ${res.status}${suffix}).`);
        err.status = 502;
        throw err;
      }
    }
    return;
  }

  if (BREVO_API_KEY) {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": BREVO_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        sender: { name: "Grant Initiative", email: BREVO_SENDER_EMAIL },
        to: [{ email: recipientEmail }],
        subject,
        textContent: text
      }),
      signal
    });
    if (!res.ok) {
      const detail = await readEmailProviderError(res);
      console.error("Brevo notification failed:", res.status, detail);
      if (required) {
        const suffix = detail ? `: ${detail}` : "";
        const err = new Error(`Unable to send verification code email (Brevo HTTP ${res.status}${suffix}).`);
        err.status = 502;
        throw err;
      }
    }
    return;
  }

  if (required) {
    const err = new Error("Email delivery is not configured. Set RESEND_API_KEY or BREVO_API_KEY in Netlify.");
    err.status = 500;
    throw err;
  }
}

async function notifyAdminNewApplication() {
  try {
    await sendAdminEmail({
      subject: "New User Applied",
      text: "A new user has applied.",
      required: false
    });
  } catch (err) {
    console.error("Admin notification error:", err?.message || err);
  }
}

async function sbFetch(pathAndQuery, options = {}) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error(
      "Cloud database is not configured yet. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Netlify Environment Variables."
    );
  }
  const headers = {
    apikey: SUPABASE_KEY,
    "Content-Type": "application/json",
    ...(SUPABASE_KEY.startsWith("eyJ") ? { Authorization: `Bearer ${SUPABASE_KEY}` } : {}),
    ...(options.headers || {})
  };
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    ...options,
    headers
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg =
      (data && typeof data === "object" && (data.message || data.error || data.hint)) ||
      (typeof data === "string" && data) ||
      `Database error (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.code = data && data.code;
    throw err;
  }
  return {
    data,
    totalCount: parseContentRangeTotal(res.headers.get("content-range"))
  };
}

async function countByStatus(statusFilter) {
  const filter = statusFilter ? `&status=eq.${encodeURIComponent(statusFilter)}` : "";
  const { totalCount } = await sbFetch(`applications?select=id${filter}&limit=1`, {
    method: "GET",
    headers: { Prefer: "count=exact" }
  });
  return totalCount;
}

function sanitizePostgrestToken(val) {
  return String(val || "").replace(/[,()"'\\*]/g, "").trim();
}

export default async function handler(req) {
  try {
    const url = new URL(req.url);
    const route = url.pathname.replace(/^\/(\.netlify\/functions\/api|api)\/?/, "");
    const method = req.method.toUpperCase();

    if (method === "OPTIONS") {
      return new Response(null, { status: 204 });
    }

    /* ---------------- Health & Public Summary ---------------- */
    if (route === "health" && method === "GET") {
      const total = await countByStatus();
      return json(200, { ok: true, engine: "postgres", total });
    }

    if (route === "public/summary" && method === "GET") {
      const { data, totalCount } = await sbFetch(
        "applications?select=reference_id,name,country,location,category,status,submitted_at&order=id.desc&limit=4",
        { headers: { Prefer: "count=exact" } }
      );
      const recent = (data || []).map((row) => ({
        id: row.reference_id,
        name: row.name,
        location: row.country || row.location,
        vibe: row.category,
        status: row.status,
        submittedAt: row.submitted_at
      }));
      return json(200, { total: totalCount, recent });
    }

    if (route === "applications/status" && method === "GET") {
      const q = (url.searchParams.get("q") || "").trim();
      if (!q) return json(400, { error: "Query parameter q is required." });

      const clean = sanitizePostgrestToken(q);
      if (!clean) return json(200, { found: false, application: null });

      const qUpper = clean.toUpperCase();
      const qLower = clean.toLowerCase();
      const orExpr = `or=(reference_id.eq.${encodeURIComponent(qUpper)},email_lower.eq.${encodeURIComponent(qLower)},contact_lower.eq.${encodeURIComponent(qLower)},phone.eq.${encodeURIComponent(clean)},office_phone.eq.${encodeURIComponent(clean)},home_phone.eq.${encodeURIComponent(clean)})`;
      const { data } = await sbFetch(
        `applications?select=reference_id,username,name,location,country,category,applicant_type,amount_requested,status,admin_note,submitted_at,reviewed_at&${orExpr}&order=id.desc&limit=1`
      );
      if (!data || data.length === 0) {
        return json(200, { found: false, application: null });
      }
      const r = data[0];
      return json(200, {
        found: true,
        application: {
          id: r.reference_id,
          username: r.username || "",
          name: r.name,
          location: r.country || r.location,
          country: r.country || r.location,
          vibe: r.category,
          applicantType: r.applicant_type,
          amountRequested: r.amount_requested,
          status: r.status,
          adminNote: r.admin_note || "",
          submittedAt: r.submitted_at,
          reviewedAt: r.reviewed_at || null
        }
      });
    }

    /* ---------------- Submit Application ---------------- */
    if (route === "applications" && method === "POST") {
      const body = await req.json();
      const username = String(body.username || "").trim();
      const password = String(body.password || "");
      const name = String(body.name || "").trim();
      const country = String(body.country || body.location || "").trim();
      const email = String(body.email || "").trim();
      const phone = String(body.phone || "").trim();
      const SSN_Number = String(body.SSN_Number || "").trim();
      const ID_Number = String(body.ID_Number || "").trim();
      const contact =
        String(body.contact || "").trim() ||
        [email, phone, SSN_Number, ID_Number].filter(Boolean).join(" | "); 

      const ageConfirmed = body.ageConfirmed !== false;
      const applicantType = String(body.applicantType || "Individual").trim();
      const vibe = String(body.vibe || "Individual & Family Relief").trim();
      const amountRequested = String(body.amountRequested || "").trim();
      const note = String(body.note || "").trim();
      const supportingDetails = String(body.supportingDetails || "").trim();
      const preferredContact = String(body.preferredContact || "Email").trim();

      const photoName = String(body.photoName || "").trim();
      const photoMime = String(body.photoMime || "").trim();
      const photoData = String(body.photoData || "").trim();

      const whyApplying = String(body.whyApplying || "").trim();
      const improveSituation = String(body.improveSituation || "").trim();
      const estimatedAmount = String(body.estimatedAmount || "").trim();
      const receivedAssistanceBefore = String(body.receivedAssistanceBefore || "No").trim();
      const howMoneyUsed = String(body.howMoneyUsed || "").trim();

      const supportingDocName = String(body.supportingDocName || "").trim();
      const supportingDocMime = String(body.supportingDocMime || "").trim();
      const supportingDocData = String(body.supportingDocData || "").trim();

      if (!name || !country || (!email && !contact) || !phone) {
        return json(400, {
          error: "Full legal name, country of residence, email address, and contact number are required."
        });
      }
      if (!username || username.length < 3 || !/^[a-zA-Z0-9_.-]+$/.test(username)) {
        return json(400, {
          error: "Username must be at least 3 characters (letters, numbers, ., _, - only)."
        });
      }
      if (!password || password.length < 6) {
        return json(400, { error: "Password must be at least 6 characters long." });
      }
      if (!ageConfirmed) {
        return json(400, { error: "Age confirmation (18+) is required." });
      }
      if (
        photoData &&
        (photoData.length > 2000000 ||
          !/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(photoData))
      ) {
        return json(400, {
          error: "Uploaded picture must be a valid PNG, JPEG, WebP, or GIF image under 1.5 MB."
        });
      }
      if (
        supportingDocData &&
        (supportingDocData.length > 2200000 ||
          !/^data:(image\/(png|jpeg|jpg|webp|gif)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(
            supportingDocData
          ))
      ) {
        return json(400, {
          error: "Supporting document must be a valid PDF, PNG, JPEG, WebP, or GIF file under 1.5 MB."
        });
      }

      const existing = await sbFetch(
        `applications?select=reference_id&username_lower=eq.${encodeURIComponent(username.toLowerCase())}&limit=1`
      );
      if (existing.data && existing.data.length > 0) {
        return json(409, { error: "That username is already taken. Please choose another username." });
      }

      const { salt, hash } = hashPassword(password);
      let created = null;

      for (let attempt = 0; attempt < 5; attempt++) {
        const randNum = Math.floor(1000000 + Math.random() * 8999999);
        const refId = `GR-2026-${randNum}`;
        try {
          const { data } = await sbFetch(`applications?select=${SELECT_COLS}`, {
            method: "POST",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify({
              reference_id: refId,
              username,
              password_salt: salt,
              password_hash: hash,
              name,
              location: country,
              country,
              contact,
              email,
              phone,
              SSN_Number: SSN_Number,
              ID_Number: ID_Number,
              age_confirmed: true,
              applicant_type: applicantType,
              category: vibe,
              amount_requested: amountRequested,
              statement: note,
              supporting_details: supportingDetails,
              preferred_contact: preferredContact,
              photo_name: photoName,
              photo_mime: photoMime,
              photo_data: photoData,
              why_applying: whyApplying,
              improve_situation: improveSituation,
              estimated_amount: estimatedAmount,
              received_assistance_before: receivedAssistanceBefore,
              how_money_used: howMoneyUsed,
              supporting_doc_name: supportingDocName,
              supporting_doc_mime: supportingDocMime,
              supporting_doc_data: supportingDocData,
              status: "pending"
            })
          });
          if (data && data.length > 0) {
            created = formatRecord(data[0]);
            break;
          }
        } catch (err) {
          if (attempt === 4 || err.code !== "23505") throw err;
        }
      }

      await notifyAdminNewApplication();

      const token = signToken(created.id, "profile", 1440);
      return json(201, { application: created, token });
    }

    /* ---------------- Applicant Auth & Profile ---------------- */
    if (route === "applicant/login" && method === "POST") {
      const body = await req.json();
      const username = String(body.username || "").trim();
      const password = String(body.password || "");
      if (!username || !password) {
        return json(400, { error: "Username and password are required." });
      }

      const { data } = await sbFetch(
        `applications?select=${SELECT_COLS},password_salt,password_hash&username_lower=eq.${encodeURIComponent(
          username.toLowerCase()
        )}&limit=1`
      );
      if (!data || data.length === 0) {
        return json(401, { error: "Invalid username or password." });
      }
      const row = data[0];
      if (!verifyPassword(password, row.password_salt, row.password_hash)) {
        return json(401, { error: "Invalid username or password." });
      }
      const token = signToken(row.reference_id, "profile", 1440);
      return json(200, { token, application: formatRecord(row) });
    }

    if (route === "applicant/profile" && method === "GET") {
      const auth = req.headers.get("authorization") || "";
      const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
      const payload = verifyToken(bearer, "profile");
      if (!payload) {
        return json(401, { error: "Please sign in to view your profile." });
      }
      const { data } = await sbFetch(
        `applications?select=${SELECT_COLS}&reference_id=eq.${encodeURIComponent(payload.ref)}&limit=1`
      );
      if (!data || data.length === 0) {
        return json(404, { error: "Applicant profile not found." });
      }
      return json(200, { application: formatRecord(data[0]) });
    }

    if (route === "applicant/reset-verify" && method === "POST") {
      const body = await req.json();
      const username = String(body.username || "").trim();
      const email = String(body.email || "").trim();
      const referenceId = String(body.referenceId || "").trim();
      if (!username || !email || !referenceId) {
        return json(400, {
          error: "Username, registered email address, and Reference ID are all required."
        });
      }

      const { data } = await sbFetch(
        `applications?select=reference_id&username_lower=eq.${encodeURIComponent(
          username.toLowerCase()
        )}&email_lower=eq.${encodeURIComponent(
          email.toLowerCase()
        )}&reference_id=eq.${encodeURIComponent(referenceId.toUpperCase())}&limit=1`
      );
      if (!data || data.length === 0) {
        return json(404, {
          error: "No account matched that Username, Email Address, and Reference ID."
        });
      }
      const resetToken = signToken(data[0].reference_id, "reset", 10);
      return json(200, { ok: true, resetToken });
    }

    if (route === "applicant/reset-password" && method === "POST") {
      const body = await req.json();
      const resetToken = String(body.resetToken || "").trim();
      const newPassword = String(body.newPassword || "");
      const payload = verifyToken(resetToken, "reset");
      if (!payload) {
        return json(401, {
          error: "Reset verification expired or invalid. Please verify your details again."
        });
      }
      if (!newPassword || newPassword.length < 8) {
        return json(400, { error: "New password must be at least 8 characters long." });
      }
      const { salt, hash } = hashPassword(newPassword);
      await sbFetch(`applications?reference_id=eq.${encodeURIComponent(payload.ref)}`, {
        method: "PATCH",
        body: JSON.stringify({ password_salt: salt, password_hash: hash })
      });
      return json(200, { ok: true });
    }

    /* ---------------- Admin Endpoints ---------------- */
    if (route === "admin/login" && method === "POST") {
      const body = await req.json();
      const { configured, valid } = await verifyAdminPasscode(body.passcode);
      if (!configured) {
        return json(500, { ok: false, error: "ADMIN_PASSCODE is not set in Netlify Environment Variables." });
      }
      if (valid) {
        return json(200, { ok: true });
      }
      return json(401, { ok: false, error: "Incorrect officer passcode." });
    }

    if (route === "admin/reset-request" && method === "POST") {
      const code = String(crypto.randomInt(100000, 1000000));
      const nonce = crypto.randomBytes(12).toString("hex");
      const otpHash = crypto.createHmac("sha256", TOKEN_SECRET).update(`${nonce}:${code}`).digest("hex");
      const challengeToken = signToken(`${nonce}:${otpHash}`, "admin-reset", 10);

      await sendAdminEmail({
        subject: "Admin Officer Passcode Reset Code",
        text: `Your Grant Officer passcode reset verification code is: ${code}\n\nThis code expires in 10 minutes. If you did not request a passcode reset, you can safely ignore this email.`,
        required: true
      });

      return json(200, { ok: true, challengeToken });
    }

    if (route === "admin/reset-confirm" && method === "POST") {
      const body = await req.json();
      const challengeToken = String(body.challengeToken || "").trim();
      const code = String(body.code || "").trim();
      const newPasscode = String(body.newPasscode || "").trim();

      const payload = verifyToken(challengeToken, "admin-reset");
      if (!payload || typeof payload.ref !== "string" || !payload.ref.includes(":")) {
        return json(401, { error: "Reset code expired or invalid. Please request a new verification code." });
      }

      const [nonce, expectedHex] = payload.ref.split(":");
      const actualBuf = crypto.createHmac("sha256", TOKEN_SECRET).update(`${nonce}:${code}`).digest();
      const expectedBuf = Buffer.from(expectedHex || "", "hex");
      if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
        return json(401, { error: "Incorrect verification code. Please check your email and try again." });
      }

      if (!newPasscode || newPasscode.length < 6) {
        return json(400, { error: "New officer passcode must be at least 6 characters long." });
      }

      await saveStoredAdminPasscodeHash(newPasscode);
      return json(200, { ok: true });
    }

    if (route === "admin/change-passcode" && method === "POST") {
      if (!(await isAdmin(req))) return json(401, { error: "Unauthorized" });
      const body = await req.json();
      const { configured, valid } = await verifyAdminPasscode(body.currentPasscode);
      if (!configured || !valid) {
        return json(401, { error: "Current officer passcode is incorrect." });
      }

      const newPasscode = String(body.newPasscode || "").trim();
      if (!newPasscode || newPasscode.length < 6) {
        return json(400, { error: "New officer passcode must be at least 6 characters long." });
      }

      await saveStoredAdminPasscodeHash(newPasscode);
      return json(200, { ok: true });
    }

    if (route === "admin/applications" && method === "GET") {
      if (!(await isAdmin(req))) return json(401, { error: "Unauthorized" });

      const statusFilter = (url.searchParams.get("status") || "").trim().toLowerCase();
      const qRaw = (url.searchParams.get("q") || "").trim();
      const page = Math.max(1, Number(url.searchParams.get("page") || 1));
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 25)));

      const filters = [];
      if (["pending", "accepted", "declined"].includes(statusFilter)) {
        filters.push(`status=eq.${statusFilter}`);
      }
      const cleanQ = sanitizePostgrestToken(qRaw);
      if (cleanQ) {
        const pat = `*${cleanQ}*`;
        filters.push(
          `or=(reference_id.ilike.${encodeURIComponent(pat)},username.ilike.${encodeURIComponent(pat)},name.ilike.${encodeURIComponent(pat)},country.ilike.${encodeURIComponent(pat)},email.ilike.${encodeURIComponent(pat)},phone.ilike.${encodeURIComponent(pat)},office_phone.ilike.${encodeURIComponent(pat)},home_phone.ilike.${encodeURIComponent(pat)},category.ilike.${encodeURIComponent(pat)})`
        );
      }
      const filterStr = filters.length ? `&${filters.join("&")}` : "";

      const [total, pending, accepted, declined] = await Promise.all([
        countByStatus(),
        countByStatus("pending"),
        countByStatus("accepted"),
        countByStatus("declined")
      ]);

      const offset = (page - 1) * limit;
      const { data, totalCount } = await sbFetch(
        `applications?select=${SELECT_COLS}${filterStr}&order=id.desc`,
        {
          headers: {
            Prefer: "count=exact",
            Range: `${offset}-${offset + limit - 1}`
          }
        }
      );

      const totalPages = Math.max(1, Math.ceil(totalCount / limit));
      return json(200, {
        stats: { total, pending, accepted, declined },
        pagination: {
          page: Math.min(page, totalPages),
          limit,
          totalFiltered: totalCount,
          totalPages
        },
        items: (data || []).map(formatRecord)
      });
    }

    if (route.startsWith("admin/applications/") && method === "PATCH") {
      if (!(await isAdmin(req))) return json(401, { error: "Unauthorized" });
      const refId = decodeURIComponent(route.slice("admin/applications/".length));
      const body = await req.json();
      const status = String(body.status || "").trim().toLowerCase();
      if (!["pending", "accepted", "declined"].includes(status)) {
        return json(400, { error: "Invalid status." });
      }
      const adminNote = String(body.adminNote || "").trim();
      const reviewedAt = status === "pending" ? null : new Date().toISOString();

      const { data } = await sbFetch(
        `applications?reference_id=eq.${encodeURIComponent(refId)}&select=${SELECT_COLS}`,
        {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ status, admin_note: adminNote, reviewed_at: reviewedAt })
        }
      );
      if (!data || data.length === 0) {
        return json(404, { error: "Application not found." });
      }
      return json(200, { application: formatRecord(data[0]) });
    }

    if (route.startsWith("admin/applications/") && method === "DELETE") {
      if (!(await isAdmin(req))) return json(401, { error: "Unauthorized" });
      const refId = decodeURIComponent(route.slice("admin/applications/".length));
      await sbFetch(`applications?reference_id=eq.${encodeURIComponent(refId)}`, {
        method: "DELETE"
      });
      return json(200, { ok: true });
    }

    if (route === "admin/applications" && method === "DELETE") {
      if (!(await isAdmin(req))) return json(401, { error: "Unauthorized" });
      await sbFetch("applications?id=gt.0", { method: "DELETE" });
      return json(200, { ok: true });
    }

    if (route === "admin/export" && method === "GET") {
      if (!(await isAdmin(req))) return json(401, { error: "Unauthorized" });
      const exportCols =
        "reference_id,username,name,country,email,phone,SSN_Number,ID_Number,age_confirmed,applicant_type,category,amount_requested,statement,why_applying,improve_situation,estimated_amount,received_assistance_before,how_money_used,supporting_details,supporting_doc_name,preferred_contact,photo_name,status,admin_note,submitted_at,reviewed_at";
      const allRows = [];
      let offset = 0;
      const batch = 1000;
      while (true) {
        const { data } = await sbFetch(
          `applications?select=${exportCols}&order=id.desc`,
          { headers: { Range: `${offset}-${offset + batch - 1}` } }
        );
        if (!data || data.length === 0) break;
        allRows.push(...data);
        if (data.length < batch) break;
        offset += batch;
      }

      const headers = [
        "Reference ID",
        "Username",
        "Full Legal Name",
        "Country of Residence",
        "Email Address",
        "Contact Number",
        "SSN_Number",
        "ID_Number",
        "Age 18+",
        "Applicant Type",
        "Purpose of Grant",
        "Amount Requested",
        "Explanation of Financial Need",
        "Why Applying",
        "How Funding Improves Situation",
        "Estimated Amount Required",
        "Received Assistance Before",
        "How Money Will Be Used",
        "Supporting Details",
        "Supporting Doc Uploaded",
        "Preferred Outcome Contact",
        "Picture Uploaded",
        "Status",
        "Officer Note",
        "Submitted At",
        "Reviewed At"
      ];
      const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const csv = [
        headers.map(esc).join(","),
        ...allRows.map((r) =>
          [
            r.reference_id,
            r.username,
            r.name,
            r.country,
            r.email,
            r.phone,
            r.SSN_Number,
            r.ID_Number,
            r.age_confirmed ? "Yes (18+)" : "No",
            r.applicant_type,
            r.category,
            r.amount_requested,
            r.statement,
            r.why_applying,
            r.improve_situation,
            r.estimated_amount,
            r.received_assistance_before,
            r.how_money_used,
            r.supporting_details,
            r.supporting_doc_name ? `Yes (${r.supporting_doc_name})` : "No",
            r.preferred_contact,
            r.photo_name ? `Yes (${r.photo_name})` : "No",
            r.status,
            r.admin_note,
            r.submitted_at,
            r.reviewed_at || ""
          ]
            .map(esc)
            .join(",")
        )
      ].join("\n");

      return new Response(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="ayomide-grant-applications.csv"'
        }
      });
    }

    return json(404, { error: "Endpoint not found." });
  } catch (err) {
    return json(err.status || 500, { error: err.message || "Internal server error." });
  }
}

export const config = {
  path: "/api/*"
};
