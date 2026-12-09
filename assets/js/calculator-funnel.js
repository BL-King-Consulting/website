/* Calculator Order/Lead Form (INIT-0006) & Booking Funnel UTM Pass-Through (INIT-0020).
 * Reads live state from <blkc-calculator> into the quote/order form before submit,
 * and forwards src + utm_* parameters onto all [data-booking-link] anchors. */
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

  function getSearchParams() {
    try {
      return new URLSearchParams(window.location.search);
    } catch (e) {
      return null;
    }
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

  function readCalculatorSnapshot(calcEl) {
    if (!calcEl) {
      return null;
    }
    var state = calcEl.state || {};
    var compliance = state.compliance || calcEl.getAttribute("default-compliance") || "cui";
    var platform = state.platform || calcEl.getAttribute("default-platform") || "microsoft";
    var tier = state.tier || calcEl.getAttribute("default-tier") || "1-7";
    var pkg = state.package || calcEl.getAttribute("default-package") || "PP";
    var contractTerm = state.contractTerm || "3yr";
    var paymentFreq = state.paymentFreq || "aa";
    var computerCount = state.computerCount || "";

    var totalText = "";
    var perComputerText = "";
    var summaryText = "";

    try {
      if (calcEl.shadowRoot) {
        var totalEl = calcEl.shadowRoot.getElementById("monthly-price");
        var perEl = calcEl.shadowRoot.getElementById("annual-price");
        var sumEl = calcEl.shadowRoot.getElementById("config-summary");
        if (totalEl) totalText = totalEl.textContent.trim();
        if (perEl) perComputerText = perEl.textContent.trim();
        if (sumEl) summaryText = sumEl.textContent.trim();
      }
    } catch (e) {
      /* closed shadow root fallback */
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
      return "Configure options above to attach your estimate automatically.";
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
      parts.push("Estimate: " + snap.totalText);
    }
    return parts.join(" — ");
  }

  function wireCalculatorForms() {
    var sections = document.querySelectorAll("[data-calc-order-section]");
    var params = getSearchParams();

    sections.forEach(function (section) {
      var calcEl = section.querySelector("blkc-calculator");
      var form = section.querySelector("[data-calc-order-form]");
      var summaryBanner = section.querySelector("[data-calc-summary-text]");
      if (!form) {
        return;
      }

      function syncHiddenFields() {
        var snap = readCalculatorSnapshot(calcEl);
        var setVal = function (name, value) {
          var input = form.querySelector('input[name="' + name + '"]');
          if (input) {
            input.value = value == null ? "" : String(value);
          }
        };

        setVal("Source Page", window.location.pathname);
        if (params) {
          setVal("Campaign Src", params.get("src") || section.getAttribute("data-calc-src") || "");
          setVal("UTM Source", params.get("utm_source") || "");
          setVal("UTM Medium", params.get("utm_medium") || "");
          setVal("UTM Campaign", params.get("utm_campaign") || "");
          setVal("UTM Term", params.get("utm_term") || "");
          setVal("UTM Content", params.get("utm_content") || "");
        }

        if (snap) {
          setVal("Calculator Summary", formatSummary(snap));
          setVal("Compliance Track", snap.compliance);
          setVal("Platform", snap.platform);
          setVal("Volume Tier", snap.tier);
          setVal("Service Package", snap.package);
          setVal("Contract Term", snap.contractTerm);
          setVal("Payment Cadence", snap.paymentFreq);
          setVal("Endpoint Count", snap.computerCount);
          setVal("Estimated Total", snap.totalText);
          setVal("Estimated Per Endpoint", snap.perComputerText);
          if (summaryBanner) {
            summaryBanner.textContent = formatSummary(snap);
          }
        }
      }

      syncHiddenFields();
      if (calcEl) {
        calcEl.addEventListener("click", function () {
          setTimeout(syncHiddenFields, 80);
        });
        calcEl.addEventListener("change", function () {
          setTimeout(syncHiddenFields, 80);
        });
      }
      setTimeout(syncHiddenFields, 1000);
      setTimeout(syncHiddenFields, 2500);

      form.addEventListener("submit", function () {
        syncHiddenFields();
        var snap = readCalculatorSnapshot(calcEl);
        pushEvent("calculator_order_form_submitted", {
          calc_compliance: snap ? snap.compliance : "",
          calc_platform: snap ? snap.platform : "",
          calc_tier: snap ? snap.tier : "",
          calc_package: snap ? snap.package : ""
        });
      });
    });
  }

  function wireBookingLinks() {
    var links = document.querySelectorAll("a[data-booking-link]");
    var params = getSearchParams();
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
          var val = params ? params.get(key) : null;
          if (val) {
            url.searchParams.set(key, val.slice(0, 80));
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

  function init() {
    wireCalculatorForms();
    wireBookingLinks();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
