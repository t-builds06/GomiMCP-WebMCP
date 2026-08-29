import { state, loadMunicipalityRules, renderOfficialCard, showConfirmation } from "./app.js?v=20260829-judge3";
import { getDisposalRule, prepareBulkyPickup, resolveItem } from "./rule-engine.js?v=20260829-judge2";

function updateStatus(text, tone = "neutral") {
  const status = document.querySelector("#webmcp-status");
  status.textContent = text;
  status.dataset.tone = tone;
}

const municipalityInput = {
  type: "string",
  enum: ["midori", "aoba"],
  description: "Optional municipality ID. Use 'midori' for みどり市 / Midori City and 'aoba' for あおば市 / Aoba City. If omitted, use the municipality currently selected on the page."
};

async function ensureMunicipality(municipality) {
  if (!municipality || municipality === state.municipality) return;

  await loadMunicipalityRules(municipality);

  const select = document.querySelector("#municipality");
  const cityName = document.querySelector("#city-name");
  if (select) select.value = municipality;
  if (cityName) cityName.textContent = state.municipalityData.municipality.name_en;
}

let activitySequence = 0;

async function traceTool(name, input, execute) {
  const id = `${Date.now()}-${++activitySequence}`;
  const started = { id, name, input, phase: "started" };
  document.dispatchEvent(new CustomEvent("gomimcp:tool-activity", { detail: started }));
  try {
    const result = await execute();
    document.dispatchEvent(new CustomEvent("gomimcp:tool-activity", {
      detail: { ...started, phase: "completed", result }
    }));
    return result;
  } catch (error) {
    document.dispatchEvent(new CustomEvent("gomimcp:tool-activity", {
      detail: { ...started, phase: "failed", error: error instanceof Error ? error.message : String(error) }
    }));
    throw error;
  }
}

async function registerTools() {
  if (!document.modelContext?.registerTool) {
    updateStatus("WebMCP unavailable in this browser", "warning");
    return;
  }

  const tools = [
    {
      name: "resolve_item",
      title: "Resolve waste item",
      description: "Use this tool first whenever a user asks how to dispose of an item in Midori City/みどり市 or Aoba City/あおば市. Semantically interpret descriptive human wording into a concise ordinary item concept before calling; do not merely copy a long description. For a request containing multiple items, call this tool separately for every item and preserve stated quantities; never combine item names into one query. Pass municipality='midori' or municipality='aoba' to match the named city. Only normalize when one meaning is reasonably clear. If several items remain plausible or status is ambiguous, stop for that item and ask the user instead of choosing a candidate.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Concise ordinary item name after interpreting the user's descriptive wording; one item per call" },
          municipality: municipalityInput
        },
        required: ["query"]
      },
      annotations: { readOnlyHint: true },
      execute: async ({ query, municipality }) => {
        return traceTool("resolve_item", { query, municipality }, async () => {
          await ensureMunicipality(municipality);
          const result = resolveItem(query, state.municipalityData);
          if (result.status !== "resolved") renderOfficialCard(result);
          return result;
        });
      }
    },
    {
      name: "get_disposal_rule",
      title: "Get disposal rule",
      description: "Call this after resolve_item succeeds, once for each resolved item. Return the fictional municipality's declared demo rule using the canonical item_id, quantity, dimensions, and contents state supplied by the user. Pass municipality='midori' for みどり市 or municipality='aoba' for あおば市. Never invent missing conditions. If risk_level is high or auto_confirmation_allowed is false, explain the rule but do not automatically continue to an action.",
      inputSchema: {
        type: "object",
        properties: {
          item_id: { type: "string", description: "Canonical waste item ID" },
          quantity: { type: "number", minimum: 1, description: "Number of items" },
          longest_side_cm: { type: "number", minimum: 0, description: "Longest side in centimetres, when known" },
          contents_remaining: { type: "boolean", description: "Whether contents remain, when relevant" },
          municipality: municipalityInput
        },
        required: ["item_id"]
      },
      annotations: { readOnlyHint: true },
      execute: async ({ item_id, quantity = 1, longest_side_cm, contents_remaining, municipality }) => {
        return traceTool("get_disposal_rule", { item_id, quantity, longest_side_cm, contents_remaining, municipality }, async () => {
          await ensureMunicipality(municipality);
          const result = getDisposalRule({ itemId: item_id, quantity, longest_side_cm, contents_remaining }, state.municipalityData);
          renderOfficialCard(result);
          return result;
        });
      }
    },
    {
      name: "prepare_bulky_pickup",
      title: "Prepare bulky pickup",
      description: "Call this only after get_disposal_rule says the item is bulky and reservation_required=true, and call it separately for each eligible item. It prepares but never finalizes a pickup. Pass municipality='midori' for みどり市 or municipality='aoba' for あおば市. Never call it for high-risk items; those require manual review. A confirmation_required result opens the page's Human Confirmation Gate, and only a human click can finalize the demo.",
      inputSchema: {
        type: "object",
        properties: {
          item_id: { type: "string", description: "Canonical waste item ID" },
          quantity: { type: "number", minimum: 1, description: "Number of items" },
          longest_side_cm: { type: "number", minimum: 0, description: "Longest side in centimetres, when known" },
          contents_remaining: { type: "boolean", description: "Whether contents remain, when relevant" },
          municipality: municipalityInput
        },
        required: ["item_id"]
      },
      annotations: { readOnlyHint: false },
      execute: async ({ item_id, quantity = 1, longest_side_cm, contents_remaining, municipality }) => {
        return traceTool("prepare_bulky_pickup", { item_id, quantity, longest_side_cm, contents_remaining, municipality }, async () => {
          await ensureMunicipality(municipality);
          const result = prepareBulkyPickup({ itemId: item_id, quantity, longest_side_cm, contents_remaining }, state.municipalityData);
          if (result.status === "confirmation_required") showConfirmation(result);
          else renderOfficialCard(result.rule ?? result);
          return result;
        });
      }
    }
  ];

  await Promise.all(tools.map((tool) => document.modelContext.registerTool(tool)));
  updateStatus(`${tools.length} WebMCP tools registered`, "success");
}

document.addEventListener("gomimcp:ready", () => {
  registerTools().catch((error) => {
    console.error("WebMCP registration failed", error);
    updateStatus("WebMCP registration failed", "warning");
  });
}, { once: true });
