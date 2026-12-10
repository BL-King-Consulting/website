/* Calculator Order/Lead Form (INIT-0006) & Booking Funnel UTM Pass-Through (INIT-0020).
 * Reads live state from <blkc-calculator> into the quote/order form before submit,
 * persists landing campaign parameters across navigation via sessionStorage,
 * gates submission until calculator initialization is verified, prevents duplicate
 * submissions, and provides a recoverable failure path with draft retention. */
(function () {
  "use strict";

  if (window.__blkcCalculatorFunnelInit) {
    return;
  }
  window.__blkcCalculatorFunnelInit = true;

  var UTM_KEYS = [
    "src",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content"
  ];
  var CAMPAIGN_STORAGE_KEY = "blkc_campaign_params";
  var DRAFT_STORAGE_PREFIX = "blkc_calc_draft_";
  var PENDING_STORAGE_PREFIX = "blkc_calc_pending_";
  var SUBMISSION_ID_PREFIX = "blkc_calc_subid_";
  var CALC_READY_TIMEOUT_MS = 15000;
  var CALC_POLL_INTERVAL_MS = 250;

  var DRAFT_FIELDS = [
    "Full Name",
    "Company",
    "Email",
    "Phone",
    "Notes",
    "SMS Consent"
  ];

  function safeStorageGet(key) {
    try {
      return window.sessionStorage ? window.sessionStorage.getItem(key) : null;
    } catch (e) {
      return null;
    }
  }

  function safeStorageSet(key, value) {
    try {
      if (window.sessionStorage) {
        window.sessionStorage.setItem(key, value);
      }
    } catch (e) {
      /* sessionStorage may be disabled in private browsing */
    }
  }

  function safeStorageRemove(key) {
    try {
      if (window.sessionStorage) {
        window.sessionStorage.removeItem(key);
      }
    } catch (e) {
      /* ignore */
    }
  }

  function clearAllDraftsOnThankYou() {
    var pathname = (window.location && window.location.pathname) || "";
    if (!/thank-you\/?$/i.test(pathname)) {
      return;
    }
    try {
      if (!window.sessionStorage) {
        return;
      }
      var keysToRemove = [];
      for (var i = 0; i < window.sessionStorage.length; i++) {
        var k = window.sessionStorage.key(i);
        if (
          k &&
          (k.indexOf(DRAFT_STORAGE_PREFIX) === 0 ||
            k.indexOf(PENDING_STORAGE_PREFIX) === 0 ||
            k.indexOf(SUBMISSION_ID_PREFIX) === 0)
        ) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach(function (k) {
        window.sessionStorage.removeItem(k);
      });
    } catch (e) {
      /* ignore */
    }
  }

  function getCampaignParams() {
    var stored = {};
    var raw = safeStorageGet(CAMPAIGN_STORAGE_KEY);
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          stored = parsed;
        }
      } catch (e) {
        stored = {};
      }
    }

    var changed = false;
    try {
      var urlParams = new URLSearchParams(window.location.search || "");
      UTM_KEYS.forEach(function (key) {
        var val = urlParams.get(key);
        if (val && val.trim()) {
          var clean = val.trim().slice(0, 80);
          if (stored[key] !== clean) {
            stored[key] = clean;
            changed = true;
          }
        }
      });
    } catch (e) {
      /* ignore malformed search string */
    }

    if (changed) {
      safeStorageSet(CAMPAIGN_STORAGE_KEY, JSON.stringify(stored));
    }

    return stored;
  }

  function pushEvent(name, detail) {
    try {
      window.dataLayer = window.dataLayer || [];
      var payload = { event: name, page: window.location.pathname };
      if (detail) {
        Object.keys(detail).forEach(function (k) {
          payload[k] = detail[k];
        });
      }
      window.dataLayer.push(payload);
    } catch (e) {
      /* analytics is optional */
    }
  }

  function parseCurrency(text) {
    if (!text) {
      return NaN;
    }
    var cleaned = String(text).replace(/[^0-9.]/g, "");
    if (!cleaned) {
      return NaN;
    }
    var num = Number(cleaned);
    return isFinite(num) && num > 0 ? num : NaN;
  }

  function formatUsd(amount) {
    if (!isFinite(amount) || amount <= 0) {
      return "";
    }
    return (
      "$" +
      amount.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
    );
  }

  function generateSubmissionId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === "function") {
        return window.crypto.randomUUID();
      }
    } catch (e) {
      /* fallback below */
    }
    return (
      "sub_" +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).slice(2, 10)
    );
  }

  function isCalculatorReady(calcEl) {
    if (!calcEl || !calcEl.state || typeof calcEl.state !== "object") {
      return false;
    }
    var state = calcEl.state;
    var count = Number(state.computerCount);
    if (
      !state.compliance ||
      !state.platform ||
      !state.tier ||
      !state.package ||
      !isFinite(count) ||
      count < 1
    ) {
      return false;
    }
    try {
      if (!calcEl.shadowRoot) {
        return false;
      }
      var totalEl = calcEl.shadowRoot.getElementById("monthly-price");
      var perEl = calcEl.shadowRoot.getElementById("annual-price");
      var totalText = totalEl ? totalEl.textContent.trim() : "";
      var perText = perEl ? perEl.textContent.trim() : "";
      return !isNaN(parseCurrency(totalText)) && !isNaN(parseCurrency(perText));
    } catch (e) {
      return false;
    }
  }

  function readCalculatorSnapshot(calcEl) {
    if (!isCalculatorReady(calcEl)) {
      return null;
    }
    var state = calcEl.state;
    var compliance = String(state.compliance);
    var platform = String(state.platform);
    var tier = String(state.tier);
    var pkg = String(state.package);
    var contractTerm = String(state.contractTerm || "3yr");
    var paymentFreq = String(state.paymentFreq || "aa");
    var computerCount = Number(state.computerCount);

    /* Upstream blkc-calculator.js shadow DOM contract:
     *   #monthly-price -> "Total Annual Cost" (aggregate: perComputer * computerCount)
     *   #annual-price  -> "Per-Computer Annual" (single-endpoint annual rate)
     *   #config-summary -> human-readable configuration summary
     * Defensive guard: if computerCount > 1 and #annual-price ever reflects an
     * aggregate total (>= #monthly-price), divide total by computerCount so
     * "Estimated Per Endpoint" never records an aggregate total. */
    var totalEl = calcEl.shadowRoot.getElementById("monthly-price");
    var perEl = calcEl.shadowRoot.getElementById("annual-price");
    var sumEl = calcEl.shadowRoot.getElementById("config-summary");

    var totalText = totalEl ? totalEl.textContent.trim() : "";
    var perComputerText = perEl ? perEl.textContent.trim() : "";
    var summaryText = sumEl ? sumEl.textContent.trim() : "";

    var totalAmount = parseCurrency(totalText);
    var perAmount = parseCurrency(perComputerText);
    if (
      computerCount > 1 &&
      !isNaN(totalAmount) &&
      (isNaN(perAmount) || perAmount >= totalAmount)
    ) {
      perComputerText = formatUsd(totalAmount / computerCount);
    }

    return {
      compliance: compliance,
      platform: platform,
      tier: tier,
      package: pkg,
      contractTerm: contractTerm,
      paymentFreq: paymentFreq,
      computerCount: computerCount,
      summaryText: summaryText,
      totalText: totalText,
      perComputerText: perComputerText
    };
  }

  function formatSummary(snap) {
    if (!snap) {
      return "Loading calculator configuration...";
    }
    var parts = [];
    if (snap.summaryText) {
      parts.push(snap.summaryText);
    } else {
      parts.push(
        (snap.compliance === "itar" ? "ITAR/EAR (CUI Specified)" : "CUI") +
          " | " +
          (snap.platform === "google" ? "Google Workspace" : "Microsoft 365") +
          " | Tier " +
          snap.tier
      );
    }
    if (snap.computerCount) {
      parts.push(snap.computerCount + " endpoints");
    }
    if (snap.package) {
      parts.push("Package: " + snap.package);
    }
    if (snap.contractTerm) {
      parts.push("Term: " + snap.contractTerm);
    }
    if (snap.totalText) {
      parts.push("Total: " + snap.totalText);
    }
    if (snap.perComputerText) {
      parts.push("Per Endpoint: " + snap.perComputerText);
    }
    return parts.join(" — ");
  }

  function buildMailtoHref(companyEmail, calcSrc, snap, formValues) {
    var email = companyEmail || "info@blking.net";
    var subject = "CMMC Cost Calculator Quote Request (" + (calcSrc || "calculator") + ")";
    var lines = [
      "Hello BL King Consulting team,",
      "",
      "I would like to request a formal CMMC quote with the following details:",
      ""
    ];
    if (formValues) {
      if (formValues["Full Name"]) lines.push("Full Name: " + formValues["Full Name"]);
      if (formValues["Company"]) lines.push("Company: " + formValues["Company"]);
      if (formValues["Email"]) lines.push("Email: " + formValues["Email"]);
      if (formValues["Phone"]) lines.push("Phone: " + formValues["Phone"]);
      if (formValues["Notes"]) lines.push("Notes: " + formValues["Notes"]);
    }
    if (snap) {
      lines.push("");
      lines.push("Calculator Configuration:");
      lines.push("Summary: " + formatSummary(snap));
      lines.push("Estimated Total: " + snap.totalText);
      lines.push("Estimated Per Endpoint: " + snap.perComputerText);
      lines.push("Endpoints: " + snap.computerCount);
    }
    return (
      "mailto:" +
      email +
      "?subject=" +
      encodeURIComponent(subject) +
      "&body=" +
      encodeURIComponent(lines.join("\n"))
    );
  }

  function wireCalculatorForms() {
    var sections = document.querySelectorAll("[data-calc-order-section]");
    var campaignParams = getCampaignParams();

    sections.forEach(function (section, index) {
      var calcEl = section.querySelector("blkc-calculator");
      var form = section.querySelector("[data-calc-order-form]");
      var summaryBanner = section.querySelector("[data-calc-summary-text]");
      var statusEl = section.querySelector("[data-calc-status]");
      var fallbackEl = section.querySelector("[data-calc-fallback]");
      var fallbackMsgEl = section.querySelector("[data-calc-fallback-message]");
      var retryBtn = section.querySelector("[data-calc-retry]");
      var mailtoLink = section.querySelector("[data-calc-mailto]");
      var submitBtn = form
        ? form.querySelector("[data-calc-submit], button[type='submit']")
        : null;

      if (!form) {
        return;
      }

      var formKey =
        (window.location.pathname || "/") +
        "#" +
        (form.getAttribute("data-form-id") || String(index));
      var draftKey = DRAFT_STORAGE_PREFIX + formKey;
      var pendingKey = PENDING_STORAGE_PREFIX + formKey;
      var subIdKey = SUBMISSION_ID_PREFIX + formKey;
      var companyEmail = section.getAttribute("data-company-email") || "info@blking.net";
      var calcSrc = section.getAttribute("data-calc-src") || "calculator";

      var isSubmitting = false;
      var calcReady = false;
      var shadowObserver = null;

      function getFormValues() {
        var values = {};
        DRAFT_FIELDS.forEach(function (name) {
          var field = form.querySelector('[name="' + name + '"]');
          if (!field) return;
          if (field.type === "checkbox") {
            values[name] = Boolean(field.checked);
          } else {
            values[name] = field.value || "";
          }
        });
        return values;
      }

      function saveDraft() {
        safeStorageSet(draftKey, JSON.stringify(getFormValues()));
      }

      function restoreDraft() {
        var raw = safeStorageGet(draftKey);
        if (!raw) return;
        try {
          var saved = JSON.parse(raw);
          if (!saved || typeof saved !== "object") return;
          DRAFT_FIELDS.forEach(function (name) {
            var field = form.querySelector('[name="' + name + '"]');
            if (!field || saved[name] === undefined) return;
            if (field.type === "checkbox") {
              field.checked = Boolean(saved[name]);
            } else if (!field.value) {
              field.value = String(saved[name]);
            }
          });
        } catch (e) {
          /* ignore corrupt draft */
        }
      }

      function getOrCreateSubmissionId() {
        var existing = safeStorageGet(subIdKey);
        if (existing) {
          return existing;
        }
        var created = generateSubmissionId();
        safeStorageSet(subIdKey, created);
        return created;
      }

      function setSubmitEnabled(enabled, label) {
        if (!submitBtn) return;
        submitBtn.disabled = !enabled;
        submitBtn.setAttribute("aria-disabled", enabled ? "false" : "true");
        if (label) {
          submitBtn.textContent = label;
        } else {
          submitBtn.textContent =
            submitBtn.getAttribute("data-default-label") || "Request Formal Quote";
        }
      }

      function setStatus(message, isError) {
        if (!statusEl) return;
        if (!message) {
          statusEl.hidden = true;
          statusEl.textContent = "";
          statusEl.removeAttribute("data-state");
          return;
        }
        statusEl.hidden = false;
        statusEl.textContent = message;
        if (isError) {
          statusEl.setAttribute("data-state", "error");
        } else {
          statusEl.removeAttribute("data-state");
        }
      }

      function showFallback(message, snap) {
        if (!fallbackEl) return;
        if (fallbackMsgEl && message) {
          fallbackMsgEl.textContent = message;
        }
        if (mailtoLink) {
          mailtoLink.setAttribute(
            "href",
            buildMailtoHref(companyEmail, calcSrc, snap, getFormValues())
          );
        }
        fallbackEl.hidden = false;
      }

      function hideFallback() {
        if (fallbackEl) {
          fallbackEl.hidden = true;
        }
      }

      function setHiddenVal(name, value) {
        var input = form.querySelector('input[name="' + name + '"]');
        if (input) {
          input.value = value == null ? "" : String(value);
        }
      }

      function syncHiddenFields() {
        var snap = readCalculatorSnapshot(calcEl);
        setHiddenVal("Source Page", window.location.pathname);
        setHiddenVal("Campaign Src", campaignParams.src || calcSrc || "");
        setHiddenVal("UTM Source", campaignParams.utm_source || "");
        setHiddenVal("UTM Medium", campaignParams.utm_medium || "");
        setHiddenVal("UTM Campaign", campaignParams.utm_campaign || "");
        setHiddenVal("UTM Term", campaignParams.utm_term || "");
        setHiddenVal("UTM Content", campaignParams.utm_content || "");
        setHiddenVal("Submission ID", getOrCreateSubmissionId());

        if (snap) {
          calcReady = true;
          setHiddenVal("Calculator Summary", formatSummary(snap));
          setHiddenVal("Compliance Track", snap.compliance);
          setHiddenVal("Platform", snap.platform);
          setHiddenVal("Volume Tier", snap.tier);
          setHiddenVal("Service Package", snap.package);
          setHiddenVal("Contract Term", snap.contractTerm);
          setHiddenVal("Payment Cadence", snap.paymentFreq);
          setHiddenVal("Endpoint Count", snap.computerCount);
          setHiddenVal("Estimated Total", snap.totalText);
          setHiddenVal("Estimated Per Endpoint", snap.perComputerText);
          if (summaryBanner) {
            summaryBanner.textContent = formatSummary(snap);
          }
          if (!isSubmitting) {
            setSubmitEnabled(true);
            setStatus("", false);
          }
          if (mailtoLink) {
            mailtoLink.setAttribute(
              "href",
              buildMailtoHref(companyEmail, calcSrc, snap, getFormValues())
            );
          }
          attachShadowObserver();
          return snap;
        }

        calcReady = false;
        if (!isSubmitting) {
          setSubmitEnabled(false);
        }
        return null;
      }

      function attachShadowObserver() {
        if (shadowObserver || !calcEl || !calcEl.shadowRoot || typeof MutationObserver === "undefined") {
          return;
        }
        try {
          shadowObserver = new MutationObserver(function () {
            syncHiddenFields();
          });
          shadowObserver.observe(calcEl.shadowRoot, {
            subtree: true,
            childList: true,
            characterData: true
          });
        } catch (e) {
          /* ignore observer errors */
        }
      }

      restoreDraft();
      setSubmitEnabled(false);
      syncHiddenFields();

      // Poll until calculator initializes or timeout elapses
      var startedAt = Date.now();
      var pollTimer = setInterval(function () {
        if (syncHiddenFields()) {
          clearInterval(pollTimer);
          return;
        }
        if (Date.now() - startedAt >= CALC_READY_TIMEOUT_MS) {
          clearInterval(pollTimer);
          setStatus(
            "The CMMC Cost Calculator did not finish loading. To avoid sending an incomplete quote, please refresh the page or use the direct contact options below.",
            true
          );
          showFallback(
            "The interactive calculator could not be reached. Your form details are preserved below — you can email or call our team directly.",
            null
          );
        }
      }, CALC_POLL_INTERVAL_MS);

      if (window.customElements && typeof window.customElements.whenDefined === "function") {
        window.customElements.whenDefined("blkc-calculator").then(function () {
          setTimeout(syncHiddenFields, 50);
          setTimeout(syncHiddenFields, 250);
        });
      }

      if (calcEl) {
        calcEl.addEventListener("click", function () {
          setTimeout(syncHiddenFields, 80);
        });
        calcEl.addEventListener("change", function () {
          setTimeout(syncHiddenFields, 80);
        });
      }

      form.addEventListener("input", function () {
        saveDraft();
        if (mailtoLink) {
          mailtoLink.setAttribute(
            "href",
            buildMailtoHref(companyEmail, calcSrc, readCalculatorSnapshot(calcEl), getFormValues())
          );
        }
      });
      form.addEventListener("change", saveDraft);

      if (retryBtn) {
        retryBtn.addEventListener("click", function () {
          hideFallback();
          isSubmitting = false;
          var snap = syncHiddenFields();
          if (!snap) {
            setStatus(
              "Waiting for the CMMC Cost Calculator to finish loading before retrying.",
              true
            );
            return;
          }
          if (typeof form.requestSubmit === "function") {
            form.requestSubmit();
          } else if (submitBtn) {
            submitBtn.click();
          }
        });
      }

      // Recover gracefully if the visitor navigates Back from an interrupted or failed FormSubmit POST
      function handleReturnRecovery() {
        if (safeStorageGet(pendingKey) === "1") {
          safeStorageRemove(pendingKey);
          isSubmitting = false;
          restoreDraft();
          var snap = syncHiddenFields();
          setSubmitEnabled(Boolean(snap));
          showFallback(
            "It looks like your quote submission was interrupted or the form service could not be reached. Your entered details have been retained below — you can retry or email your configuration directly.",
            snap
          );
        }
      }

      handleReturnRecovery();
      window.addEventListener("pageshow", handleReturnRecovery);

      form.addEventListener("submit", function (event) {
        if (isSubmitting) {
          event.preventDefault();
          return;
        }

        var snap = syncHiddenFields();
        if (!calcReady || !snap) {
          event.preventDefault();
          setStatus(
            "Please wait for the CMMC Cost Calculator to finish loading so your configuration and estimate are included.",
            true
          );
          return;
        }

        saveDraft();

        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          event.preventDefault();
          showFallback(
            "You appear to be offline. Your entered details have been saved — reconnect and retry, or email/call us directly.",
            snap
          );
          return;
        }

        hideFallback();
        isSubmitting = true;
        safeStorageSet(pendingKey, "1");
        setSubmitEnabled(false, "Submitting...");

        pushEvent("calculator_order_form_submitted", {
          calc_compliance: snap.compliance,
          calc_platform: snap.platform,
          calc_tier: snap.tier,
          calc_package: snap.package,
          submission_id: getOrCreateSubmissionId()
        });
      });
    });
  }

  function wireBookingLinks() {
    var links = document.querySelectorAll("a[data-booking-link]");
    var campaignParams = getCampaignParams();
    var defaultSrc =
      window.location.pathname.replace(/^\/|\/$/g, "").replace(/\//g, "_") || "home";

    links.forEach(function (link) {
      var rawHref = link.getAttribute("href");
      if (!rawHref) {
        return;
      }
      try {
        var url = new URL(rawHref, window.location.origin);
        UTM_KEYS.forEach(function (key) {
          var val = campaignParams[key];
          if (val) {
            url.searchParams.set(key, String(val).slice(0, 80));
          }
        });
        if (!url.searchParams.get("src")) {
          url.searchParams.set(
            "src",
            link.getAttribute("data-booking-src") || defaultSrc
          );
        }
        link.setAttribute("href", url.toString());
      } catch (e) {
        /* keep original href */
      }

      link.addEventListener("click", function () {
        pushEvent("booking_cta_clicked", {
          booking_src: link.getAttribute("data-booking-src") || defaultSrc,
          booking_href: link.getAttribute("href")
        });
      });
    });
  }

  window.__blkcCalculatorFunnel = {
    parseCurrency: parseCurrency,
    formatUsd: formatUsd,
    isCalculatorReady: isCalculatorReady,
    readCalculatorSnapshot: readCalculatorSnapshot,
    formatSummary: formatSummary,
    getCampaignParams: getCampaignParams,
    buildMailtoHref: buildMailtoHref
  };

  function init() {
    clearAllDraftsOnThankYou();
    getCampaignParams();
    wireCalculatorForms();
    wireBookingLinks();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
