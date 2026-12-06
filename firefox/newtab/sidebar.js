const providerSelect = document.querySelector("#provider");
const providerName = document.querySelector("#provider-name");
const pageTitle = document.querySelector("#page-title");
const pageUrl = document.querySelector("#page-url");
const providerStatus = document.querySelector("#status");
const openButton = document.querySelector("#open");
const copyButton = document.querySelector("#copy");
let activeTab = null;

async function refreshActiveTab() {
  try {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    activeTab = tabs[0] || null;
    pageTitle.textContent = activeTab?.title || "No hay una pestaña activa.";
    pageUrl.textContent = activeTab?.url || "";
    return activeTab;
  } catch (error) {
    activeTab = null;
    pageTitle.textContent = "No se pudo leer la pestaña activa.";
    pageUrl.textContent = "";
    providerStatus.textContent = "Firefox no permitió consultar la pestaña actual.";
    console.error("Linden sidebar: no se pudo consultar la pestaña activa.", error);
    return null;
  }
}

async function copyPageContext(tab) {
  if (!tab?.url) {
    providerStatus.textContent = "No hay una página activa para compartir.";
    return false;
  }

  try {
    await navigator.clipboard.writeText((tab.title || "Página") + "\n" + tab.url);
    providerStatus.textContent = "Título y enlace copiados.";
    return true;
  } catch (error) {
    providerStatus.textContent = "No se pudo copiar el contexto. El proveedor se abrirá sin él.";
    console.error("Linden sidebar: no se pudo copiar el contexto.", error);
    return false;
  }
}

providerSelect.addEventListener("change", () => {
  providerName.textContent = providerSelect.selectedOptions[0]?.textContent || "Proveedor";
  providerStatus.textContent = "";
});

openButton.addEventListener("click", async () => {
  const tab = await refreshActiveTab();
  const copied = await copyPageContext(tab);

  try {
    await browser.tabs.create({ url: providerSelect.value });
    if (copied) {
      providerStatus.textContent = "Contexto copiado; el proveedor se abrió en una pestaña nueva.";
    } else if (tab?.url) {
      providerStatus.textContent = "El proveedor se abrió en una pestaña nueva, sin el contexto.";
    } else {
      providerStatus.textContent = "El proveedor se abrió en una pestaña nueva. No se encontró una página para compartir.";
    }
  } catch (error) {
    providerStatus.textContent = "No se pudo abrir el proveedor.";
    console.error("Linden sidebar: no se pudo abrir el proveedor.", error);
  }
});

copyButton.addEventListener("click", async () => {
  const tab = await refreshActiveTab();
  await copyPageContext(tab);
});

document.querySelector("#close").addEventListener("click", () => browser.sidebarAction.close());
browser.tabs.onActivated.addListener(() => refreshActiveTab());
browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (tabId === activeTab?.id && (changeInfo.url || changeInfo.title)) {
    refreshActiveTab();
  }
});

refreshActiveTab();
