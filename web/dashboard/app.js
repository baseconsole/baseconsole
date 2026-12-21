const sandboxesEl = document.getElementById("sandboxes");
const driverBadge = document.getElementById("driver-badge");

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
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
  card.innerHTML = `
    <div class="id">${sb.ID}</div>
    <div class="meta">driver: ${sb.Driver} &middot; network: ${sb.Spec.AllowNetwork ? "allowed" : "blocked"} &middot; created ${new Date(sb.CreatedAt).toLocaleString()}</div>
    <div class="exec-row">
      <input type="text" placeholder="command, e.g. echo hello" value="echo hello" />
      <button class="run">Run</button>
      <button class="secondary destroy">Destroy</button>
    </div>
    <pre class="output" hidden></pre>
  `;
  const input = card.querySelector("input");
  const output = card.querySelector(".output");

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

  return card;
}

document.getElementById("create-btn").addEventListener("click", async () => {
  const allowNetwork = document.getElementById("allow-network").checked;
  await api("POST", "/v1/sandboxes", { allow_network: allowNetwork });
  await loadSandboxes();
});

document.getElementById("refresh-btn").addEventListener("click", loadSandboxes);

loadHealth();
loadSandboxes();
setInterval(loadHealth, 10000);
