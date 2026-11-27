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
