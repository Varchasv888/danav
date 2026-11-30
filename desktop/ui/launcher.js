const invoke = window.__TAURI__.core.invoke;
const status = document.querySelector("#status");
const form = document.querySelector("#terminal");
const address = document.querySelector("#address");
const button = form.querySelector("button");

async function connect() {
  button.disabled = true;
  status.textContent = "Checking the server…";
  try { await invoke("connect_terminal", { address: address.value }); }
  catch (error) { status.textContent = String(error); }
  finally { button.disabled = false; }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void connect();
});

async function ready() {
  const result = await invoke("desktop_status");
  if (result.terminal) {
    form.hidden = false;
    status.textContent = "Connect to the Manav server for this business.";
    if (result.server) {
      address.value = result.server;
      await connect();
    }
    return;
  }
  if (result.ready) {
    await invoke("open_standalone");
    return;
  }
  if (result.error) {
    status.textContent = result.error;
    return;
  }
  setTimeout(() => void ready().catch(fail), 350);
}
function fail(error) { status.textContent = String(error); }
void ready().catch(fail);
