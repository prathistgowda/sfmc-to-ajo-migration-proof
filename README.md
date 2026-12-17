# SFMC → Native AJO Sendoff Reconciliation

**Project context:** Credit One Bank · Aug 2024–Nov 2026. Company named as project context only; synthetic rebuild, no bank data, code, confidential details or official endorsement.

Deterministic proof engine for migrating an AJO custom-action email sendoff
(into Salesforce Marketing Cloud) to native AJO email.

The journeys already live in Adobe Journey Optimizer. Audiences qualify in
Adobe Experience Platform. Then, at the moment of send, the journey calls a
custom action — and the email actually leaves from Salesforce Marketing
Cloud. Moving that sendoff native means rendering rules, send-time
eligibility, suppression truth, feedback, and measurement each get an
explicit new home. This engine proves the mechanical part of that move
before any volume moves.

It sends nothing and connects to neither platform. It compares the two
sides' records and explains every difference.

## What it checks

- Duplicate Contact Keys and missing keys in the SFMC extract
- Identity split (one CRM ID, many AEP profiles) and collapse risk
  (one email resolving to many CRM IDs)
- Consent-timeline conflicts across SFMC and AEP — latest instruction
  wins, ties resolve to opted out, winning source shown per profile
- Eligibility with a named reason for every exclusion, so a count delta
  decomposes into named causes instead of one unexplained number
- In-flight profile disposition at cutover — finish on the old path,
  re-enter on the new one, or map to the equivalent step; never both,
  never neither, never a silent restart

## Run

```bash
npm test   # 6/6 passing on labelled synthetic fixtures
```

## Input shape

`reconcileMigration({ sfmcContacts, aepProfiles, inFlight })` in
`src/reconcile.mjs`. See `examples/synthetic.json` for a labelled
synthetic fixture. Output: summary counts, per-contact decisions with
reasons, in-flight decisions, and findings.

## Data

All fixtures are synthetic and labelled as such. No client data,
no platform calls, no credentials.

## Limits

The engine proves mechanical reconciliation exhaustively. It does not
decide whether a business rule should exist, whether a template reads
well, or whether a consent interpretation is legally accepted. Verify
platform behaviour against current Adobe and Salesforce documentation
for your licence and configuration.

## Companion writing

- Article: [Your AJO Journey Sends Through SFMC. Moving the Sendoff Native Is the Real Migration.](https://medium.com/@prathist/your-ajo-journey-sends-through-sfmc-moving-the-sendoff-native-is-the-real-migration-51d018bd5c8e) — manual playbook without a tool + with-tool workflow
- Portfolio: [prathistgowda.github.io](https://prathistgowda.github.io/) — what was done, decisions, proof


## Expert decision brief

- **Decision:** Cut over journey-by-journey or hold — the sendoff is the migration.
- **Failure seam:** Journeys run in AJO while rendering, suppression truth, bounce feedback, and measurement still live in SFMC behind a custom action.
- **Proof to demand:** Payload-contract inventory; template rules extracted to native homes; consent/suppression reconciled by reason before volume; parallel-run counts matched identity, eligibility, and in-flight disposition.
- **Hold / rollback trigger:** Consent conflict unresolved or parallel-run counts diverge. Custom action stays as rollback until reconciliation is exact.

Synthetic, deterministic proof only — verify product behaviour against current Adobe Experience League documentation and sandbox evidence before applying to a live org.

## Resume skill mapping

SFMC-to-AJO/AEP migration: audience/journey/personalization mapping into XDM attributes, AJO fragments and Handlebars, suppression/fatigue parity, encrypted REST custom actions, and CJA parity tagging — the resume's migration and migration-tooling work, modelled synthetically.

Credit One Bank is named as project context only; no client data is published here, examples are synthetic and labelled.
