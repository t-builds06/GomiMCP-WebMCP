function normalizeText(value = "") {
  return String(value)
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\s　]+/g, " ");
}

function uniqueById(items) {
  const seen = new Set();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function resolveItem(query, municipalityData) {
  const normalized = normalizeText(query);
  if (!normalized) {
    return { status: "insufficient_information", required: ["query"] };
  }

  const items = municipalityData?.items ?? [];
  const exact = items.filter((item) => {
    const aliases = [item.id, item.names?.ja, item.names?.en, ...(item.aliases ?? [])]
      .filter(Boolean)
      .map(normalizeText);
    return aliases.includes(normalized);
  });

  if (exact.length === 1) {
    return { status: "resolved", item_id: exact[0].id, item: exact[0] };
  }

  const partial = uniqueById(
    items.filter((item) => {
      // Partial matching is deliberately limited to canonical names. Large official
      // synonym lists contain ordinary words (for example a reading such as
      // "しない") that would otherwise create unsafe false positives.
      const aliases = [item.id, item.names?.ja, item.names?.en]
        .filter(Boolean)
        .map(normalizeText);
      return aliases.some((alias) => alias && (normalized.includes(alias) || alias.includes(normalized)));
    })
  );

  if (partial.length === 1) {
    return { status: "resolved", item_id: partial[0].id, item: partial[0] };
  }

  if (partial.length > 1) {
    return {
      status: "ambiguous",
      candidates: partial.map((item) => ({
        item_id: item.id,
        label: item.names?.ja ?? item.id,
        risk_level: item.risk_level ?? "low"
      }))
    };
  }

  if (/電池|バッテリー|battery/.test(normalized)) {
    const batteryCandidates = items.filter((item) => /battery/.test(item.id));
    if (batteryCandidates.length > 1) {
      return {
        status: "ambiguous",
        candidates: batteryCandidates.map((item) => ({
          item_id: item.id,
          label: item.names?.ja ?? item.id,
          risk_level: item.risk_level ?? "high"
        }))
      };
    }
  }

  return { status: "not_found", message: "No official rule was found." };
}

function compareNumber(actual, expected) {
  if (typeof actual !== "number") return false;
  if (expected.gte !== undefined && actual < expected.gte) return false;
  if (expected.gt !== undefined && actual <= expected.gt) return false;
  if (expected.lte !== undefined && actual > expected.lte) return false;
  if (expected.lt !== undefined && actual >= expected.lt) return false;
  if (expected.eq !== undefined && actual !== expected.eq) return false;
  return true;
}

function ruleMatches(rule, context) {
  const conditions = rule.conditions ?? {};
  return Object.entries(conditions).every(([key, expected]) => {
    const actual = context[key];
    if (expected && typeof expected === "object" && !Array.isArray(expected)) {
      return compareNumber(actual, expected);
    }
    return actual === expected;
  });
}

function requiredContextKeys(rules, context) {
  return [...new Set(rules.flatMap((rule) => Object.keys(rule.conditions ?? {})))]
    .filter((key) => context[key] === undefined);
}

export function getCollectionDay(category, municipalityData) {
  return municipalityData?.collection_days?.[category] ?? null;
}

export function getDisposalRule({ itemId, quantity = 1, longest_side_cm, contents_remaining }, municipalityData) {
  if (!itemId) {
    return { status: "insufficient_information", required: ["item_id"] };
  }
  if (!Number.isFinite(quantity) || quantity < 1) {
    return { status: "invalid_input", message: "quantity must be a positive number" };
  }

  const item = (municipalityData?.items ?? []).find((candidate) => candidate.id === itemId);
  if (!item) {
    return { status: "not_found", message: "No official rule was found." };
  }

  const rules = [...(item.rules ?? [])].sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
  const context = { quantity, longest_side_cm, contents_remaining, risk_level: item.risk_level ?? "low" };
  const matched = rules.find((rule) => ruleMatches(rule, context));
  if (!matched) {
    const required = requiredContextKeys(rules, context);
    return { status: "insufficient_information", required: required.length ? required : ["official_rule_review"] };
  }

  const result = matched.result;
  return {
    status: "resolved",
    municipality: {
      id: municipalityData.municipality.id,
      name: municipalityData.municipality.name_ja,
      name_en: municipalityData.municipality.name_en
    },
    item: {
      id: item.id,
      label: item.names?.ja ?? item.id,
      label_en: item.names?.en ?? item.id,
      risk_level: item.risk_level ?? "low"
    },
    rule: {
      ...result,
      collection_day: getCollectionDay(result.category, municipalityData)
    },
    provenance: {
      source_type: municipalityData.source?.type ?? "unknown",
      source_url: municipalityData.source?.url ?? null,
      rule_version: municipalityData.version ?? null,
      last_verified: municipalityData.source?.last_verified ?? null,
      notice_ja: municipalityData.source?.notice_ja ?? null
    },
    safety: item.risk_level === "high"
      ? { auto_confirmation_allowed: false, official_card_required: true }
      : { auto_confirmation_allowed: true, official_card_required: false }
  };
}

export function prepareBulkyPickup({ itemId, quantity = 1, longest_side_cm, contents_remaining }, municipalityData) {
  const resolved = getDisposalRule({ itemId, quantity, longest_side_cm, contents_remaining }, municipalityData);
  if (resolved.status !== "resolved") return resolved;

  if (resolved.item.risk_level === "high") {
    return {
      status: "manual_review_required",
      reason: "high_risk_item",
      message: "High-risk items cannot be prepared for automatic pickup.",
      rule: resolved
    };
  }

  if (resolved.rule.category !== "bulky" || !resolved.rule.reservation_required) {
    return {
      status: "not_applicable",
      message: "This item does not require bulky-waste pickup.",
      rule: resolved
    };
  }

  return {
    status: "confirmation_required",
    pickup: {
      item_id: resolved.item.id,
      item: resolved.item.label,
      quantity,
      fee: resolved.rule.fee,
      total_fee: typeof resolved.rule.fee === "number" ? resolved.rule.fee : null,
      candidate_date: null,
      collection_day: resolved.rule.collection_day
    },
    provenance: resolved.provenance
  };
}
