/**
 * Applicant Password Reset controller for reset-password.html.
 * Depends on store.js (GRANT_CONFIG, GrantStore).
 */
document.addEventListener("DOMContentLoaded", () => {
  const brandEl = document.getElementById("reset-brand-name");
  if (brandEl) brandEl.textContent = GRANT_CONFIG.brandName;

  const verifyForm = document.getElementById("reset-verify-form");
  const verifyError = document.getElementById("reset-verify-error");
  const passwordForm = document.getElementById("reset-password-form");
  const saveError = document.getElementById("reset-save-error");
  const successBox = document.getElementById("reset-success-box");
  const subtitle = document.getElementById("reset-subtitle");

  let activeResetToken = "";

  if (verifyForm) {
    verifyForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      verifyError.hidden = true;

      const username = document.getElementById("reset-username").value.trim();
      const email = document.getElementById("reset-email").value.trim();
      const refId = document.getElementById("reset-ref-id").value.trim();

      if (!username || !email || !refId) {
        verifyError.textContent = "Please fill in your username, registered email address, and Reference ID.";
        verifyError.hidden = false;
        return;
      }

      try {
        activeResetToken = await GrantStore.verifyApplicantReset(username, email, refId);
        verifyForm.hidden = true;
        passwordForm.hidden = false;
        if (subtitle) {
          subtitle.textContent = "Account verified. Enter your new password below.";
        }
      } catch (err) {
        verifyError.textContent = err.message || "Could not verify account details.";
        verifyError.hidden = false;
      }
    });
  }

  if (passwordForm) {
    passwordForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      saveError.hidden = true;

      const newPass = document.getElementById("new-password").value;
      const confirmPass = document.getElementById("confirm-new-password").value;

      if (!newPass || newPass.length < 6) {
        saveError.textContent = "New password must be at least 6 characters long.";
        saveError.hidden = false;
        return;
      }

      if (newPass !== confirmPass) {
        saveError.textContent = "New password and confirmation do not match.";
        saveError.hidden = false;
        return;
      }

      try {
        await GrantStore.resetApplicantPassword(activeResetToken, newPass);
        passwordForm.hidden = true;
        successBox.hidden = false;
        if (subtitle) {
          subtitle.hidden = true;
        }
      } catch (err) {
        saveError.textContent = err.message || "Unable to update password. Please try again.";
        saveError.hidden = false;
      }
    });
  }
});
