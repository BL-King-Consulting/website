---
layout: page
title: CMMC / CUI Quick Intake
slug: cmmc-quote
seo_title: CMMC Quote Intake | BL King Consulting
seo_description: Tell us your CMMC scope, how CUI moves through your organization, and your environment, so we can prepare an accurate quote.
faqs: null
hero_description: Tell us about your CMMC scope, how CUI moves through your organization, and your environment. Your answers let us give you an accurate quote.
hide_cta: true
---
<!--
  The form is the Formbricks link survey "CMMC / CUI Quick Intake (Prospect Quote)"
  on forms.blk.ing (survey cmxqgfwr8000u02qfxd8hrt2g). Edit the questions in
  Formbricks, not here. This page only frames it.
  The survey has no hidden fields, so src/utm_* values are not passed through
  the way /exposure-check/ does. Add them in Formbricks first if you want them.
-->

## What the form asks

- **Company and CMMC scope:** your company name, the CMMC level you are targeting, whether you are a prime or a subcontractor, the DFARS clauses in your contracts, your SPRS score, and whether you have an SSP, a POA&M or other frameworks in place.
- **How CUI moves:** the kinds of controlled data you handle, how it comes in and goes out, where it is stored, and who works with it.
- **Your environment:** your email and file platform, how many workstations, servers and mobile devices can reach CUI, and the security, network and physical access controls you have today.
- **Your sites:** your locations and whether staff work on-site, hybrid or remotely.

Most questions have a "Not sure" option, so you can answer what you know.

Not sure CMMC applies to you yet? Start with the two-minute [CMMC Exposure Check](/exposure-check/).

<div class="ci-embed">
  <iframe id="ci-frame"
          src="https://forms.blk.ing/s/cmxqgfwr8000u02qfxd8hrt2g?embed=true"
          title="CMMC / CUI Quick Intake form"
          loading="eager"></iframe>
</div>

<p class="ci-fallback">If the form does not load, <a href="https://forms.blk.ing/s/cmxqgfwr8000u02qfxd8hrt2g">open it in its own window</a>, or <a href="/contact/?src=cmmc_quote">contact us</a> and we will go through the questions with you.</p>

<p class="ci-followup">After you submit, <a href="{{ site.booking_url }}" target="_blank" rel="noopener" data-booking-link data-booking-src="cmmc_quote">book a call</a> or <a href="/contact/?src=cmmc_quote">send us a message</a> with your company name so we know how to reach you about your quote.</p>

<p class="ci-note">We use your answers to prepare your quote. How we handle what you enter is in our <a href="/privacy-policy/">privacy policy</a>.</p>

<style>
  .ci-embed { position: relative; width: 100%; max-width: 760px; height: 760px; margin: 1.5em auto; border: 1px solid #d6dbe1; border-radius: 8px; overflow: hidden; }
  .ci-embed iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
  .ci-fallback, .ci-followup, .ci-note { max-width: 760px; margin-left: auto; margin-right: auto; }
  .ci-note { font-size: 0.9rem; color: var(--gray-700); }
  @media (max-width: 600px) { .ci-embed { height: 820px; } }
</style>

<script src="/assets/js/calculator-funnel.js" defer></script>
<script>
(function () {
  "use strict";
  var FORM_ORIGIN = "https://forms.blk.ing";
  /* Formbricks posts "formbricksSurveyCompleted" when someone finishes. */
  window.addEventListener("message", function (event) {
    if (event.origin !== FORM_ORIGIN || event.data !== "formbricksSurveyCompleted") { return; }
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: "cmmc_quote_intake_completed" });
    } catch (e) { /* analytics is never required */ }
  });
})();
</script>
