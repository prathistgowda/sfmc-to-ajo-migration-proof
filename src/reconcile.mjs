// SFMC -> AJO Migration Proof Engine (synthetic data only)
// Reconciles a Salesforce Marketing Cloud contact extract against an
// Adobe Experience Platform profile extract before cutover.
// No real customer data, no platform calls: deterministic rules only.

const norm = (v) => (v == null ? "" : String(v).trim().toLowerCase());

function latestConsent(records) {
  // Latest timestamp wins; ties resolve to the safer state (opted out).
  let best = null;
  for (const r of records) {
    const t = Date.parse(r.consentUpdatedAt ?? "");
    const time = Number.isNaN(t) ? -Infinity : t;
    if (
      !best ||
      time > best.time ||
      (time === best.time && norm(r.consent) === "out" && norm(best.record.consent) !== "out")
    ) {
      best = { record: r, time };
    }
  }
  return best?.record ?? null;
}

export function reconcileMigration({ sfmcContacts = [], aepProfiles = [], inFlight = [] } = {}) {
  const findings = [];
  const add = (type, key, detail) => findings.push({ type, key, detail });

  // 1. Duplicate Contact Keys in SFMC: one person, many sendable rows.
  const byContactKey = new Map();
  for (const c of sfmcContacts) {
    const k = norm(c.contactKey);
    if (!k) { add("missing-contact-key", norm(c.email), "SFMC row has no Contact Key"); continue; }
    byContactKey.set(k, [...(byContactKey.get(k) ?? []), c]);
  }
  for (const [k, rows] of byContactKey) {
    if (rows.length > 1) add("duplicate-contact-key", k, `${rows.length} SFMC rows share one Contact Key`);
  }

  // 2. Identity collapse / split across the two identity models.
  // SFMC anchors on Contact Key; AEP anchors on a graph of namespaces.
  const aepByCrmId = new Map();
  const aepByEmail = new Map();
  for (const p of aepProfiles) {
    if (p.crmId) aepByCrmId.set(norm(p.crmId), [...(aepByCrmId.get(norm(p.crmId)) ?? []), p]);
    if (p.email) aepByEmail.set(norm(p.email), [...(aepByEmail.get(norm(p.email)) ?? []), p]);
  }
  for (const [crmId, profiles] of aepByCrmId) {
    if (profiles.length > 1) add("identity-split", crmId, `${profiles.length} AEP profiles share one CRM ID`);
  }
  for (const [email, profiles] of aepByEmail) {
    const crmIds = new Set(profiles.map((p) => norm(p.crmId)).filter(Boolean));
    if (crmIds.size > 1) add("identity-collapse-risk", email, `one email resolves to ${crmIds.size} CRM IDs`);
  }

  // 3. Per-contact migration decision.
  const decisions = [];
  for (const [contactKey, rows] of byContactKey) {
    const sfmc = latestConsent(rows);
    const email = norm(sfmc.email);
    const aepMatches = aepByCrmId.get(contactKey) ?? aepByEmail.get(email) ?? [];
    const aep = aepMatches.length === 1 ? aepMatches[0] : null;

    if (aepMatches.length === 0) add("no-aep-profile", contactKey, "no AEP profile for Contact Key or email");
    if (aepMatches.length > 1) add("ambiguous-aep-profile", contactKey, `${aepMatches.length} candidate AEP profiles`);

    // Consent: compare SFMC and AEP by timestamp, latest instruction wins.
    let consent = norm(sfmc.consent);
    let consentSource = "sfmc";
    if (aep) {
      const winner = latestConsent([
        { consent: sfmc.consent, consentUpdatedAt: sfmc.consentUpdatedAt },
        { consent: aep.consent, consentUpdatedAt: aep.consentUpdatedAt },
      ]);
      consent = norm(winner.consent);
      consentSource = winner === undefined ? consentSource : (norm(aep.consent) === consent && Date.parse(aep.consentUpdatedAt ?? "") >= Date.parse(sfmc.consentUpdatedAt ?? "") ? "aep" : "sfmc");
      if (norm(sfmc.consent) !== norm(aep.consent)) {
        add("consent-conflict", contactKey, `SFMC=${norm(sfmc.consent)} AEP=${norm(aep.consent)} -> ${consent} (${consentSource})`);
      }
    }

    const suppressed = consent === "out" || sfmc.suppressed === true || aep?.suppressed === true;
    decisions.push({
      contactKey,
      email,
      matched: Boolean(aep),
      consent,
      consentSource,
      eligibleForAjo: Boolean(aep) && !suppressed,
      reason: !aep ? "unmatched identity" : suppressed ? "suppressed / opted out" : "ready",
    });
  }

  // 4. In-flight Journey Builder profiles: never silently restart or drop.
  const inFlightDecisions = inFlight.map((j) => ({
    contactKey: norm(j.contactKey),
    journey: j.journey ?? "",
    step: j.step ?? "",
    action:
      j.hasPendingSend === true
        ? "finish-in-sfmc-or-suppress-duplicate"
        : j.step === "entry"
          ? "re-enter-ajo"
          : "map-to-ajo-equivalent-step",
  }));

  const eligible = decisions.filter((d) => d.eligibleForAjo).length;
  return {
    summary: {
      sfmcContacts: byContactKey.size,
      aepProfiles: aepProfiles.length,
      matched: decisions.filter((d) => d.matched).length,
      eligibleForAjo: eligible,
      blocked: decisions.length - eligible,
      findings: findings.length,
    },
    decisions,
    inFlightDecisions,
    findings,
  };
}
