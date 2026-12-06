const select=document.querySelector("#provider");
let activeTab=null;
async function refresh(){
 const tabs=await browser.tabs.query({active:true,currentWindow:true});
 activeTab=tabs[0]||null;
 document.querySelector("#page-title").textContent=activeTab?.title||"No hay una pestaña activa.";
 document.querySelector("#page-url").textContent=activeTab?.url||"";
}
select.addEventListener("change",()=>document.querySelector("#provider-name").textContent=select.selectedOptions[0].textContent);
document.querySelector("#open").addEventListener("click",async()=>{
 await refresh();
 if(activeTab?.url) await navigator.clipboard.writeText((activeTab.title||"Página")+"\n"+activeTab.url);
 await browser.tabs.create({url:select.value});
});
document.querySelector("#copy").addEventListener("click",async()=>{
 await refresh();
 if(!activeTab?.url)return;
 await navigator.clipboard.writeText((activeTab.title||"Página")+"\n"+activeTab.url);
 document.querySelector("#copy").textContent="Copiado";
 setTimeout(()=>document.querySelector("#copy").textContent="Copiar título y enlace",1600);
});
document.querySelector("#close").addEventListener("click",()=>browser.sidebarAction.close());
browser.tabs.onActivated.addListener(refresh);
browser.tabs.onUpdated.addListener((id,change)=>{if(id===activeTab?.id&&(change.url||change.title))refresh()});
refresh();
