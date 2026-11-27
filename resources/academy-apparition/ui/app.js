const send = (name, data = null) => {
  if (window.callEvent) {
    window.callEvent("apparition:" + name, data === null ? null : JSON.stringify(data));
  }
};

let selectedId = "";

document.querySelectorAll(".destination").forEach(button => {
  button.addEventListener("click", () => {
    selectedId = button.dataset.id;
    document.getElementById("selectedName").textContent =
      button.querySelector(".name").textContent;
    document.getElementById("destinations").classList.add("hidden");
    document.getElementById("confirmation").classList.remove("hidden");
  });
});

document.getElementById("back").addEventListener("click", () => {
  selectedId = "";
  document.getElementById("confirmation").classList.add("hidden");
  document.getElementById("destinations").classList.remove("hidden");
});

document.getElementById("confirm").addEventListener("click", () => {
  if (!selectedId) return;
  send("travel", { id: selectedId });
  selectedId = "";
});

window.addEventListener("apparition:open", () => {
  selectedId = "";
  document.getElementById("confirmation").classList.add("hidden");
  document.getElementById("destinations").classList.remove("hidden");
});

window.addEventListener("keydown", event => {
  if (event.key === "Escape") send("close");
});


const groupInvite = document.getElementById("groupInvite");

function respondToGroupInvite(accept) {
  if (!groupInvite || groupInvite.classList.contains("hidden")) return;
  send("invite-response", { accept });
  groupInvite.classList.add("hidden");
}

document.getElementById("acceptInvite").addEventListener("click", () => {
  respondToGroupInvite(true);
});

document.getElementById("declineInvite").addEventListener("click", () => {
  respondToGroupInvite(false);
});

window.addEventListener("apparition:invite", event => {
  const data = event.detail || {};
  document.getElementById("inviteLeader").textContent =
    String(data.leader || "A nearby wizard");
  document.getElementById("inviteDestination").textContent =
    String(data.destination || "Unknown destination");
  const seconds = Math.max(1, Math.ceil((Number(data.expiresIn) || 20000) / 1000));
  document.querySelector(".invite-countdown").textContent =
    "You have " + seconds + " seconds to respond.";
  groupInvite.classList.remove("hidden");
});

window.addEventListener("apparition:invite-closed", () => {
  groupInvite.classList.add("hidden");
});
