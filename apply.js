/**
 * 4-step wizard & interactive Q&A controller for apply.html.
 * Step 1: Programme Q1-Q7 pop-up answers
 * Step 2: Applicant details + picture upload
 * Step 3: Grant assessment questions + supporting documentation upload
 * Step 4: Review summary, notification preference, declaration & submit
 */
window.selectedApplicantPhoto = { name: "", mime: "", dataUrl: "" };
window.selectedSupportingDoc = { name: "", mime: "", dataUrl: "" };

document.addEventListener("DOMContentLoaded", () => {
  const qaStep = document.getElementById("qa-step");
  const formStep = document.getElementById("form-step");
  const step2Pane = document.getElementById("step2-fields");
  const step3Pane = document.getElementById("step3-fields");
  const step4Pane = document.getElementById("step4-fields");

  const step1Indicator = document.getElementById("step-indicator-1");
  const step2Indicator = document.getElementById("step-indicator-2");
  const step3Indicator = document.getElementById("step-indicator-3");
  const step4Indicator = document.getElementById("step-indicator-4");

  const stepKicker = document.getElementById("form-step-kicker");
  const stepHeading = document.getElementById("form-step-heading");

  const nextToFormBtn = document.getElementById("next-to-form-btn");
  const backToQaBtn = document.getElementById("back-to-qa-btn");
  const nextToStep3Btn = document.getElementById("next-to-step3-btn");
  const backToStep2Btn = document.getElementById("back-to-step2-btn");
  const nextToStep4Btn = document.getElementById("next-to-step4-btn");
  const backToStep3Btn = document.getElementById("back-to-step3-btn");

  const step2Error = document.getElementById("step2-error");
  const step3Error = document.getElementById("step3-error");
  const reviewBox = document.getElementById("review-summary-box");
  const qaCards = document.querySelectorAll(".qa-card");

  const photoInput = document.getElementById("entrant-photo");
  const photoPreviewWrap = document.getElementById("photo-preview-wrap");
  const photoPreviewImg = document.getElementById("photo-preview-img");
  const photoPreviewName = document.getElementById("photo-preview-name");
  const removePhotoBtn = document.getElementById("remove-photo-btn");

  const docInput = document.getElementById("entrant-supporting-doc");
  const docPreviewBar = document.getElementById("doc-preview-bar");
  const docPreviewName = document.getElementById("doc-preview-name");
  const removeDocBtn = document.getElementById("remove-doc-btn");

  // Pre-select grant track if ?track=1|2|3 is passed in URL
  const params = new URLSearchParams(window.location.search);
  const trackParam = params.get("track");
  const trackValues = {
    "1": "Individual & Family Relief",
    "2": "Opportunity & Livelihood",
    "3": "Community Organisation"
  };
  if (trackParam && trackValues[trackParam]) {
    const radio = document.querySelector(`input[name="vibe"][value="${trackValues[trackParam]}"]`);
    if (radio) radio.checked = true;
  }

  // Step 1: Click any question to pop open its answer immediately
  qaCards.forEach((card) => {
    const trigger = card.querySelector(".qa-trigger");
    const panel = card.querySelector(".qa-answer-panel");
    const icon = card.querySelector(".qa-toggle-icon");
    if (!trigger || !panel) return;

    trigger.addEventListener("click", () => {
      const isOpen = trigger.getAttribute("aria-expanded") === "true";
      const nextOpen = !isOpen;
      trigger.setAttribute("aria-expanded", String(nextOpen));
      panel.hidden = !nextOpen;
      card.classList.toggle("is-open", nextOpen);
      if (icon) icon.textContent = nextOpen ? "−" : "+";
    });
  });

  function clearPhotoSelection() {
    window.selectedApplicantPhoto = { name: "", mime: "", dataUrl: "" };
    if (photoInput) photoInput.value = "";
    if (photoPreviewWrap) photoPreviewWrap.hidden = true;
    if (photoPreviewImg) photoPreviewImg.removeAttribute("src");
  }

  function clearDocSelection() {
    window.selectedSupportingDoc = { name: "", mime: "", dataUrl: "" };
    if (docInput) docInput.value = "";
    if (docPreviewBar) docPreviewBar.hidden = true;
  }

  window.clearApplicantPhoto = clearPhotoSelection;
  window.clearSupportingDoc = clearDocSelection;

  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      if (!allowedTypes.includes(file.type)) {
        reject(new Error("Please choose a JPEG, PNG, WebP, or GIF image."));
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        reject(new Error("Image file is too large (max 10 MB before compression)."));
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Unable to read image file."));
      reader.onload = () => {
        const rawUrl = String(reader.result || "");
        if (file.type === "image/gif" && rawUrl.length < 1500000) {
          resolve({ name: file.name, mime: file.type, dataUrl: rawUrl });
          return;
        }

        const img = new Image();
        img.onerror = () => reject(new Error("Invalid image file."));
        img.onload = () => {
          const maxDim = 900;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }

          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);

          const targetMime = file.type === "image/png" ? "image/png" : "image/jpeg";
          let dataUrl = canvas.toDataURL(targetMime, 0.82);
          if (dataUrl.length > 1400000) {
            dataUrl = canvas.toDataURL("image/jpeg", 0.72);
          }
          resolve({
            name: file.name,
            mime: dataUrl.startsWith("data:image/png") ? "image/png" : "image/jpeg",
            dataUrl
          });
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function processSupportingDocFile(file) {
    return new Promise((resolve, reject) => {
      if (file.type.startsWith("image/")) {
        compressImageFile(file).then(resolve).catch(reject);
        return;
      }
      if (file.type !== "application/pdf") {
        reject(new Error("Supporting documentation must be a PDF, JPEG, PNG, WebP, or GIF file."));
        return;
      }
      if (file.size > 1500000) {
        reject(new Error("PDF file must be under 1.5 MB."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Unable to read PDF file."));
      reader.onload = () => {
        resolve({
          name: file.name,
          mime: "application/pdf",
          dataUrl: String(reader.result || "")
        });
      };
      reader.readAsDataURL(file);
    });
  }

  if (photoInput) {
    photoInput.addEventListener("change", async () => {
      if (step2Error) step2Error.hidden = true;
      const file = photoInput.files && photoInput.files[0];
      if (!file) {
        clearPhotoSelection();
        return;
      }

      try {
        const processed = await compressImageFile(file);
        window.selectedApplicantPhoto = processed;
        if (photoPreviewImg) photoPreviewImg.src = processed.dataUrl;
        if (photoPreviewName) photoPreviewName.textContent = processed.name;
        if (photoPreviewWrap) photoPreviewWrap.hidden = false;
      } catch (err) {
        clearPhotoSelection();
        if (step2Error) {
          step2Error.textContent = err.message || "Could not process selected picture.";
          step2Error.hidden = false;
        }
      }
    });
  }

  if (removePhotoBtn) {
    removePhotoBtn.addEventListener("click", clearPhotoSelection);
  }

  if (docInput) {
    docInput.addEventListener("change", async () => {
      if (step3Error) step3Error.hidden = true;
      const file = docInput.files && docInput.files[0];
      if (!file) {
        clearDocSelection();
        return;
      }

      try {
        const processed = await processSupportingDocFile(file);
        window.selectedSupportingDoc = processed;
        if (docPreviewName) docPreviewName.textContent = processed.name;
        if (docPreviewBar) docPreviewBar.hidden = false;
      } catch (err) {
        clearDocSelection();
        if (step3Error) {
          step3Error.textContent = err.message || "Could not process supporting document.";
          step3Error.hidden = false;
        }
      }
    });
  }

  if (removeDocBtn) {
    removeDocBtn.addEventListener("click", clearDocSelection);
  }

  function showStep(stepNumber) {
    if (qaStep) qaStep.hidden = stepNumber !== 1;
    if (formStep) formStep.hidden = stepNumber === 1;
    if (step2Pane) step2Pane.hidden = stepNumber !== 2;
    if (step3Pane) step3Pane.hidden = stepNumber !== 3;
    if (step4Pane) step4Pane.hidden = stepNumber !== 4;

    if (step1Indicator) {
      step1Indicator.classList.toggle("active", stepNumber === 1);
      step1Indicator.classList.toggle("completed", stepNumber > 1);
    }
    if (step2Indicator) {
      step2Indicator.classList.toggle("active", stepNumber === 2);
      step2Indicator.classList.toggle("completed", stepNumber > 2);
    }
    if (step3Indicator) {
      step3Indicator.classList.toggle("active", stepNumber === 3);
      step3Indicator.classList.toggle("completed", stepNumber > 3);
    }
    if (step4Indicator) {
      step4Indicator.classList.toggle("active", stepNumber === 4);
    }

    if (stepKicker && stepHeading) {
      if (stepNumber === 4) {
        stepKicker.textContent = "Step 4 • Final Step";
        stepHeading.textContent = "Review & Submit Application";
      } else if (stepNumber === 3) {
        stepKicker.textContent = "Step 3 • Grant Questions";
        stepHeading.textContent = "Tell Us About Your Request";
      } else {
        stepKicker.textContent = "Step 2 • Applicant Details";
        stepHeading.textContent = "Grant Application Form";
      }
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  window.setApplyWizardStep = showStep;

  function renderStep4Summary() {
    if (!reviewBox) return;
    reviewBox.textContent = "";

    const purposeInput = document.querySelector('#grant-form input[name="vibe"]:checked');
    const prevAidInput = document.querySelector('#grant-form input[name="receivedAssistanceBefore"]:checked');
    const photo = window.selectedApplicantPhoto || {};
    const doc = window.selectedSupportingDoc || {};

    const summaryPairs = [
      ["Portal Username", document.getElementById("entrant-username").value.trim()],
      ["Full Legal Name", document.getElementById("entrant-name").value.trim()],
      ["Country of Residence", document.getElementById("entrant-country").value.trim()],
      ["Email Address", document.getElementById("entrant-email").value.trim()],
      ["Contact Number", document.getElementById("entrant-phone").value.trim()],
      ["Office Phone Number", document.getElementById("entrant-office-phone").value.trim() || "None provided"],
      ["Home Phone Number", document.getElementById("entrant-home-phone").value.trim() || "None provided"],
      ["Age Confirmation", "Confirmed (18+)"],
      ["Type of Applicant", document.getElementById("entrant-type").value],
      ["Purpose of Grant", purposeInput ? purposeInput.value : "Individual & Family Relief"],
      ["Amount Requested", document.getElementById("entrant-amount").value.trim()],
      ["Explanation of Financial Need", document.getElementById("entrant-note").value.trim()],
      ["Supporting Details", document.getElementById("entrant-support").value.trim() || "None provided"],
      ["Uploaded Picture", photo.dataUrl ? photo.name : "None uploaded"],
      ["Why Applying", document.getElementById("entrant-why").value.trim()],
      ["How Funding Improves Situation", document.getElementById("entrant-improve").value.trim()],
      ["Estimated Amount Required", document.getElementById("entrant-estimated").value.trim()],
      ["Received Charitable Assistance Before", prevAidInput ? prevAidInput.value : "No"],
      ["Supporting Documentation File", doc.dataUrl ? doc.name : "None uploaded"],
      ["How Money Will Be Used", document.getElementById("entrant-how-used").value.trim()]
    ];

    for (const [label, val] of summaryPairs) {
      const row = document.createElement("div");
      row.className = "review-row";
      const lbl = document.createElement("span");
      lbl.className = "review-label";
      lbl.textContent = label;
      const valEl = document.createElement("strong");
      valEl.className = "review-val";
      valEl.textContent = val;
      row.appendChild(lbl);
      row.appendChild(valEl);
      reviewBox.appendChild(row);
    }

    if (photo.dataUrl) {
      const thumbWrap = document.createElement("div");
      thumbWrap.className = "review-photo-thumb";
      const thumb = document.createElement("img");
      thumb.src = photo.dataUrl;
      thumb.alt = photo.name || "Uploaded picture";
      thumbWrap.appendChild(thumb);
      reviewBox.appendChild(thumbWrap);
    }
  }

  if (nextToFormBtn) {
    nextToFormBtn.addEventListener("click", () => {
      showStep(2);
    });
  }

  if (backToQaBtn) {
    backToQaBtn.addEventListener("click", () => {
      showStep(1);
    });
  }

  if (nextToStep3Btn) {
    nextToStep3Btn.addEventListener("click", () => {
      if (step2Error) step2Error.hidden = true;

      const name = document.getElementById("entrant-name").value.trim();
      const country = document.getElementById("entrant-country").value.trim();
      const email = document.getElementById("entrant-email").value.trim();
      const phone = document.getElementById("entrant-phone").value.trim();
      const username = document.getElementById("entrant-username").value.trim();
      const password = document.getElementById("entrant-password").value;
      const passwordConfirm = document.getElementById("entrant-password-confirm").value;
      const amount = document.getElementById("entrant-amount").value.trim();
      const note = document.getElementById("entrant-note").value.trim();
      const ageChecked = document.getElementById("entrant-age").checked;

      if (!name || !country || !email || !phone || !username || !password || !amount || !note) {
        if (step2Error) {
          step2Error.textContent =
            "Please complete all required fields including username, password, name, country, email, contact number, amount requested, and explanation of financial need.";
          step2Error.hidden = false;
        }
        return;
      }

      if (!/^[a-zA-Z0-9_.-]{3,}$/.test(username)) {
        if (step2Error) {
          step2Error.textContent =
            "Username must be at least 3 characters and contain only letters, numbers, '.', '_', or '-'.";
          step2Error.hidden = false;
        }
        return;
      }

      if (password.length < 6) {
        if (step2Error) {
          step2Error.textContent = "Password must be at least 6 characters long.";
          step2Error.hidden = false;
        }
        return;
      }

      if (password !== passwordConfirm) {
        if (step2Error) {
          step2Error.textContent = "Password and Confirm password do not match.";
          step2Error.hidden = false;
        }
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        if (step2Error) {
          step2Error.textContent = "Please enter a valid email address.";
          step2Error.hidden = false;
        }
        return;
      }

      if (!ageChecked) {
        if (step2Error) {
          step2Error.textContent = "Please confirm that you are 18 years of age or older.";
          step2Error.hidden = false;
        }
        return;
      }

      showStep(3);
    });
  }

  if (backToStep2Btn) {
    backToStep2Btn.addEventListener("click", () => {
      showStep(2);
    });
  }

  if (nextToStep4Btn) {
    nextToStep4Btn.addEventListener("click", () => {
      if (step3Error) step3Error.hidden = true;

      const why = document.getElementById("entrant-why").value.trim();
      const improve = document.getElementById("entrant-improve").value.trim();
      const estimated = document.getElementById("entrant-estimated").value.trim();
      const howUsed = document.getElementById("entrant-how-used").value.trim();

      if (!why || !improve || !estimated || !howUsed) {
        if (step3Error) {
          step3Error.textContent =
            "Please answer why you are applying, how the funding will improve your situation, the estimated amount required, and how the money will be used.";
          step3Error.hidden = false;
        }
        return;
      }

      renderStep4Summary();
      showStep(4);
    });
  }

  if (backToStep3Btn) {
    backToStep3Btn.addEventListener("click", () => {
      showStep(3);
    });
  }
});
