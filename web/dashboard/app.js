const sandboxesEl = document.getElementById("sandboxes");
const driverBadge = document.getElementById("driver-badge");

const apiKeyInput = document.getElementById("api-key");
apiKeyInput.value = localStorage.getItem("baseconsole-api-key") || "";
apiKeyInput.addEventListener("change", () => {
  localStorage.setItem("baseconsole-api-key", apiKeyInput.value);
});

async function api(method, path, body) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (apiKeyInput.value) headers["Authorization"] = `Bearer ${apiKeyInput.value}`;

  const res = await fetch(path, {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(text || res.statusText);
  return text ? JSON.parse(text) : null;
}

async function loadHealth() {
  try {
    const h = await api("GET", "/healthz");
    driverBadge.textContent = `driver: ${h.driver}`;
  } catch (e) {
    driverBadge.textContent = "offline";
  }
}

async function loadSandboxes() {
  const list = (await api("GET", "/v1/sandboxes")) || [];
  sandboxesEl.innerHTML = "";
  if (list.length === 0) {
    sandboxesEl.innerHTML = '<div class="empty">No sandboxes yet. Create one above.</div>';
    return;
  }
  for (const sb of list.sort((a, b) => (a.CreatedAt < b.CreatedAt ? 1 : -1))) {
    sandboxesEl.appendChild(renderCard(sb));
  }
}

function renderCard(sb) {
  const card = document.createElement("div");
  card.className = "sandbox-card";
  const budgetLine = sb.Spec.MaxBudgetUSD > 0
    ? `budget: $${sb.Spec.MaxBudgetUSD.toFixed(2)} ceiling`
    : "budget: none configured";
  card.innerHTML = `
    <div class="id">${sb.ID}</div>
    <div class="meta">driver: ${sb.Driver} &middot; network: ${sb.Spec.AllowNetwork ? "allowed" : "blocked"} &middot; ${budgetLine} &middot; created ${new Date(sb.CreatedAt).toLocaleString()}</div>
    <div class="exec-row">
      <input type="text" placeholder="command, e.g. echo hello" value="echo hello" />
      <button class="run">Run</button>
      <button class="secondary destroy">Destroy</button>
    </div>
    <div class="exec-row budget-row">
      <input type="text" class="spend-amount" placeholder="spend amount, e.g. 0.25" value="0.10" style="max-width:120px" />
      <button class="secondary record-spend">Record spend</button>
      <span class="budget-status"></span>
      <button class="secondary reset-budget">Reset</button>
    </div>
    <pre class="output" hidden></pre>
  `;
  const input = card.querySelector("input");
  const output = card.querySelector(".output");
  const budgetStatusEl = card.querySelector(".budget-status");

  async function refreshBudget() {
    try {
      const b = await api("GET", `/v1/sandboxes/${sb.ID}/budget`);
      budgetStatusEl.textContent = `spent $${b.spent_usd.toFixed(2)}${b.tripped ? " — TRIPPED" : ""}`;
    } catch {
      budgetStatusEl.textContent = "";
    }
  }
  refreshBudget();

  card.querySelector(".record-spend").addEventListener("click", async () => {
    const amount = parseFloat(card.querySelector(".spend-amount").value) || 0;
    await api("POST", `/v1/sandboxes/${sb.ID}/spend`, { amount_usd: amount, note: "dashboard" });
    await refreshBudget();
  });

  card.querySelector(".reset-budget").addEventListener("click", async () => {
    await api("POST", `/v1/sandboxes/${sb.ID}/budget/reset`, {});
    await refreshBudget();
  });

  card.querySelector(".run").addEventListener("click", async () => {
    output.hidden = false;
    output.textContent = "running...";
    try {
      const r = await api("POST", `/v1/sandboxes/${sb.ID}/exec`, {
        cmd: ["sh", "-c", input.value],
      });
      output.textContent = `$ ${input.value}\n${r.Stdout}${r.Stderr ? "\n[stderr]\n" + r.Stderr : ""}\n(exit ${r.ExitCode})`;
    } catch (e) {
      output.textContent = `error: ${e.message}`;
    }
  });

  card.querySelector(".destroy").addEventListener("click", async () => {
    await api("DELETE", `/v1/sandboxes/${sb.ID}`);
    await loadSandboxes();
  });

  const ttRow = document.createElement("div");
  ttRow.className = "exec-row";
  ttRow.innerHTML = `
    <input type="text" class="cp-namespace" placeholder="memory namespace to checkpoint" value="default" />
    <button class="secondary checkpoint-btn">Checkpoint</button>
  `;
  card.appendChild(ttRow);

  ttRow.querySelector(".checkpoint-btn").addEventListener("click", async () => {
    try {
      const ns = ttRow.querySelector(".cp-namespace").value.trim() || "default";
      const cp = await api("POST", `/v1/sandboxes/${sb.ID}/checkpoints`, { memory_namespace: ns });
      const fork = await api("POST", `/v1/checkpoints/${cp.id}/fork`, {});
      output.hidden = false;
      output.textContent = `checkpoint ${cp.id} created, forked into new sandbox ${fork.sandbox.ID} (memory namespace ${fork.memory_namespace}).\nRefresh to see the forked sandbox below.`;
      await loadSandboxes();
    } catch (e) {
      output.hidden = false;
      output.textContent = `error: ${e.message}`;
    }
  });

  return card;
}

document.getElementById("create-btn").addEventListener("click", async () => {
  const allowNetwork = document.getElementById("allow-network").checked;
  const budget = parseFloat(document.getElementById("new-budget").value) || 0;
  await api("POST", "/v1/sandboxes", { allow_network: allowNetwork, max_budget_usd: budget });
  await loadSandboxes();
});

document.getElementById("refresh-btn").addEventListener("click", loadSandboxes);

loadHealth();
loadSandboxes();
setInterval(loadHealth, 10000);

// --- Versioned memory panel ---

const memOutput = document.getElementById("mem-output");

function memNamespace() {
  return document.getElementById("mem-namespace").value.trim() || "default";
}
function memKey() {
  return document.getElementById("mem-key").value.trim() || "key";
}

document.getElementById("mem-set-btn").addEventListener("click", async () => {
  memOutput.hidden = false;
  try {
    const raw = document.getElementById("mem-value").value;
    const value = JSON.parse(raw);
    const entry = await api(
      "PUT",
      `/v1/memory/${memNamespace()}/${memKey()}`,
      { value },
    );
    memOutput.textContent = `set -> version ${entry.Version ?? entry.version}\n${JSON.stringify(entry, null, 2)}`;
  } catch (e) {
    memOutput.textContent = `error: ${e.message}`;
  }
});

document.getElementById("mem-history-btn").addEventListener("click", async () => {
  memOutput.hidden = false;
  try {
    const history = await api(
      "GET",
      `/v1/memory/${memNamespace()}/${memKey()}/history`,
    );
    memOutput.textContent = JSON.stringify(history, null, 2);
  } catch (e) {
    memOutput.textContent = `error: ${e.message}`;
  }
});
