(() => {
"use strict";
const form=document.querySelector("#search-form"),input=document.querySelector("#query");
const results=document.querySelector("#results"),newsList=document.querySelector("#news-list");
const newsSection=document.querySelector("#news"),tools=document.querySelector("#search-tools");
const status=document.querySelector("#search-status"),tabs=[...document.querySelectorAll("[data-category]")];
const browser=document.querySelector("#browser"),addressForm=document.querySelector("#address-form"),addressInput=document.querySelector("#address-query");
const browserFrame=document.querySelector("#browser-frame"),browserStatus=document.querySelector("#browser-status");
const browserReaderButton=document.querySelector("#browser-reader"),readerView=document.querySelector("#reader-view"),readerContent=document.querySelector("#reader-content");
const readerLiveButton=document.querySelector("#reader-live"),browserBackButton=document.querySelector("#browser-back"),browserForwardButton=document.querySelector("#browser-forward");
const browserReloadButton=document.querySelector("#browser-reload"),browserHomeButton=document.querySelector("#browser-home"),browserExternalButton=document.querySelector("#browser-open-external");
let category="general",indexPromise,currentBrowserUrl="";
const searchRoute=location.pathname.endsWith("/search")||location.pathname.endsWith("/search/");
const assetRoot=searchRoute?"../":"./";
const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").replace(/[^\p{L}\p{N}]+/gu," ").trim();
const shortTerms=new Set(["ai","js","ts","go","ui","ux","vr","ar","os","db","ip","tv","pc","c","r","3d","4k","5g"]);
const canonicalTerm=word=>/^(?:smart)?phones?$/.test(word)?"phones":word==="tourism"?"travel":word;
const tokenize=value=>normalize(value).split(/\s+/).map(canonicalTerm).filter(word=>(word.length>2||shortTerms.has(word))&&!["para","con","por","del","las","los","una","que","the","and","for","with","from"].includes(word));
const tokens=value=>[...new Set(tokenize(value))];
function loadIndex(){if(!indexPromise)indexPromise=fetch(assetRoot+"search-index.json",{headers:{Accept:"application/json"},cache:"no-cache"}).then(r=>{if(!r.ok)throw Error("El índice de Linden no está disponible.");return r.json()}).then(v=>{if(!Array.isArray(v.documents))throw Error("El índice de Linden no es válido.");return v.documents});return indexPromise}
function safeUrl(value){try{const u=new URL(String(value||""));const host=u.hostname.toLowerCase();const local=host==="localhost"||host.endsWith(".localhost")||host==="127.0.0.1"||/^127\./.test(host)||host==="0.0.0.0"||host==="::1"||host==="[::1]";return ["https:","http:"].includes(u.protocol)&&u.hostname&&!local&&!u.username&&!u.password?u.href:""}catch{return ""}}
function directWebUrl(value){const raw=String(value||"").trim();if(!raw||/\s/.test(raw))return "";if(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw))return safeUrl(raw);return /^(?:(?:[a-z0-9-]+\.)+[a-z]{2,}|(?:\d{1,3}\.){3}\d{1,3})(?::\d+)?(?:[/?#].*)?$/i.test(raw)?safeUrl("https://"+raw):""}

function appRootUrl(){const root=new URL(assetRoot,location.href);root.search="";root.hash="";return root}
function normalizedPageUrl(value){try{const url=new URL(value);url.hash="";if(url.pathname!=="/")url.pathname=url.pathname.replace(/\/+$/,"");return url.href}catch{return ""}}
function openBrowser(value,push=true){
 const href=safeUrl(value);if(!href)return;
 if(new URL(href).origin===location.origin){location.assign(href);return}
 currentBrowserUrl=href;
 if(push){const destination=new URL(location.href);destination.search="";destination.hash="";destination.searchParams.set("url",href);history.pushState({mode:"browser",url:href},"",destination.pathname+destination.search);browserBackButton.disabled=false}
 document.body.classList.remove("searching");document.body.classList.add("browsing");
 form.hidden=true;tools.hidden=true;results.hidden=true;newsSection.hidden=true;browser.hidden=false;
 readerView.hidden=true;browserFrame.hidden=false;addressInput.value=href;browserReaderButton.hidden=true;browserReaderButton.dataset.url="";
 browserStatus.textContent="Linden intenta mostrar el sitio dentro del visor. Si no aparece, puede bloquear la inserción; prueba el texto indexado o ábrelo fuera de Linden.";
 browserFrame.src=href;
 loadIndex().then(documents=>{
  const key=normalizedPageUrl(href),match=documents.find(item=>normalizedPageUrl(item.url)===key);
  if(currentBrowserUrl===href&&match){browserReaderButton.hidden=false;browserReaderButton.dataset.url=match.url}
 }).catch(()=>{});
}
function closeBrowserView(){currentBrowserUrl="";browser.hidden=true;readerView.hidden=true;browserReaderButton.hidden=true;browserFrame.removeAttribute("src");form.hidden=false;document.body.classList.remove("browsing")}
function showIndexedText(){
 const requested=browserReaderButton.dataset.url||currentBrowserUrl;
 loadIndex().then(documents=>{
  const key=normalizedPageUrl(requested),item=documents.find(entry=>normalizedPageUrl(entry.url)===key);
  if(!item){browserStatus.textContent="No hay texto guardado para esta dirección.";return}
  browserFrame.hidden=true;readerView.hidden=false;readerContent.replaceChildren();
  const heading=document.createElement("h1");heading.textContent=item.title||requested;readerContent.append(heading);
  const domain=document.createElement("p");domain.className="reader-domain";domain.textContent=new URL(requested).hostname;readerContent.append(domain);
  if(item.description){const description=document.createElement("p");description.className="reader-description";description.textContent=item.description;readerContent.append(description)}
  const bodyText=String(item.content||item.description||"").replace(/\s+/g," ").trim();
  for(let offset=0;offset<bodyText.length&&offset<12000;offset+=900){const paragraph=document.createElement("p");paragraph.textContent=bodyText.slice(offset,offset+900);readerContent.append(paragraph)}
  const source=document.createElement("a");source.href=requested;source.target="_blank";source.rel="noopener noreferrer";source.textContent="Abrir sitio original fuera de Linden";readerContent.append(source);
  browserStatus.textContent="Vista de texto guardada por LindenBot. No es la página original en vivo.";
 }).catch(()=>{browserStatus.textContent="No se pudo cargar el texto indexado."});
}
function openAddressOrSearch(value){
 const raw=String(value||"").trim();if(!raw)return;
 const direct=directWebUrl(raw);if(direct){openBrowser(direct);return}
 const destination=new URL(assetRoot+"search/",location.href);destination.searchParams.set("q",raw);if(category!=="general")destination.searchParams.set("category",category);location.assign(destination.toString());
}
function openPageLink(event){
 if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 const anchor=event.target instanceof Element?event.target.closest("a[href]"):null;
 if(!anchor||anchor.target&&anchor.target!=="_self")return;
 const href=safeUrl(anchor.href);if(!href)return;
 event.preventDefault();openBrowser(href);
}

function oneEditApart(left,right){
 if(Math.abs(left.length-right.length)>1)return false;
 let i=0,j=0,edits=0;
 while(i<left.length&&j<right.length){
  if(left[i]===right[j]){i++;j++;continue}
  if(++edits>1)return false;
  if(left.length>right.length)i++;
  else if(right.length>left.length)j++;
  else{i++;j++}
 }
 if(i<left.length||j<right.length)edits++;
 return edits<=1
}
function bestTokenMatch(term,list){
 if((typeof list.has==="function"&&list.has(term))||(typeof list.includes==="function"&&list.includes(term)))return {word:term,quality:1};
 let best=null;
 for(const word of list){
  let quality=0;
  if(term.length>=4&&word.length>=4){
   if(word.startsWith(term))quality=.78;
   else if(term.startsWith(word)&&term.length-word.length<=2)quality=.7;
   else if(Math.min(term.length,word.length)>=6&&Math.abs(term.length-word.length)<=1&&oneEditApart(term,word))quality=.58;
  }
  if(quality>(best?.quality||0)){best={word,quality};if(quality>=.78)break}
 }
 return best
}
function rank(query,documents,imagesOnly){
 const terms=tokens(query).map(term=>term==="js"?"javascript":term);if(!terms.length)return [];
 const docs=documents.map(document=>{const title=tokens(document.title),description=tokens(document.description),content=tokens(document.content),images=Array.isArray(document.images)?document.images:[],searchable=[...tokenize(document.title),...tokenize(document.description),...tokenize(document.content)];return {document,title,description,content,images,searchable,all:new Set([...title,...description,...content])}});
 const df=new Map(terms.map(term=>[term,docs.filter(d=>bestTokenMatch(term,d.all)).length])),total=Math.max(1,docs.length),full=[],partial=[];
 const generic=document=>{const title=normalize(document.title);if(["actualidad","news","home","inicio","portada","bbc news","bbc culture","international"].includes(title))return true;try{const parts=new URL(document.url).pathname.split("/").filter(Boolean);if(!parts.length)return true;if(parts.length===1&&/^(news|mundo|es|en|international|culture|actualidad|home)$/i.test(parts[0]))return true}catch{}return false};
 for(const d of docs){
  if(imagesOnly&&!d.images.length)continue;
  const lead=normalize(`${d.document.title} ${d.document.description} ${String(d.document.content||"").slice(0,1200)}`);
  if(["paid and presented by","sponsored content","partner content"].some(term=>lead.includes(term)))continue;
  const termMatches=terms.map(term=>({term,title:bestTokenMatch(term,d.title),description:bestTokenMatch(term,d.description),content:bestTokenMatch(term,d.content)}));
  const matched=termMatches.filter(match=>match.title||match.description||match.content);if(!matched.length)continue;
  const inTitle=matched.some(match=>match.title),contentHits=matched.filter(match=>match.content).length,descriptionHits=matched.filter(match=>match.description).length;
  if(generic(d.document)&&!inTitle)continue;
  let score=0;
  for(const match of matched){
   const idf=Math.log(1+(total-(df.get(match.term)||0)+.5)/((df.get(match.term)||0)+.5));
   score+=idf*(7*(match.title?.quality||0)+3.2*(match.description?.quality||0)+.75*(match.content?.quality||0));
  }
  score+=matched.length/terms.length*2.5;
  const phrase=terms.join(" ");
  if(d.title.join(" ").includes(phrase))score+=11;
  if(d.description.join(" ").includes(phrase))score+=4.5;
  if(d.content.join(" ").includes(phrase))score+=1.6;
  if(imagesOnly)score+=Math.min(d.images.length,4)*.25;
  try{const parts=new URL(d.document.url).pathname.split("/").filter(Boolean);if(parts.length<3&&!/\d{4}/.test(d.document.url))score-=2.2;if(/\/(about|people|legal|mentions-legales|contact|tag|author|category)(\/|$)/i.test(d.document.url))score-=6;if(/\/\d{4}\/\d{1,2}\//.test(d.document.url))score+=2.2}catch{}
  if(!inTitle&&descriptionHits<1&&contentHits<(terms.length===1?1:2))continue;
  const phraseInField=d.title.join(" ").includes(phrase)||d.description.join(" ").includes(phrase)||d.content.join(" ").includes(phrase);
  const allTitle=matched.length===terms.length&&matched.every(match=>match.title);
  const allDescription=matched.length===terms.length&&matched.every(match=>match.description);
  const focused=terms.length<2||allTitle||allDescription||(phraseInField&&inTitle);
  const complete=matched.length===terms.length&&focused;
  const matchedWords=new Set(matched.map(match=>match.title?.word||match.description?.word||match.content?.word));
  const occurrences=[];d.searchable.forEach((word,position)=>{if(matchedWords.has(word))occurrences.push({word,position})});
  let left=0,bestSpan=Infinity;const windowCounts=new Map();
  for(let right=0;right<occurrences.length;right++){
   const occurrence=occurrences[right];windowCounts.set(occurrence.word,(windowCounts.get(occurrence.word)||0)+1);
   while(windowCounts.size===matchedWords.size){
    bestSpan=Math.min(bestSpan,occurrences[right].position-occurrences[left].position);
    const word=occurrences[left].word,count=windowCounts.get(word)-1;if(count)windowCounts.set(word,count);else windowCounts.delete(word);left++;
   }
  }
  const primaryHits=matched.filter(match=>match.title||match.description).length;
  const fallback=matched[0],fallbackFrequency=df.get(fallback.term)||0,fallbackRatio=fallbackFrequency/total;
  const titleOnlyFallback=terms.length>1&&matched.length===1&&Boolean(fallback.title)&&(fallback.term.length>=6?fallbackRatio<=.07:fallbackRatio<=.035);
  const enoughPartial=(matched.length>=Math.min(2,terms.length)&&(primaryHits>=2||(primaryHits>=1&&bestSpan<=80)||bestSpan<=35))||titleOnlyFallback;
  if(!complete){if(generic(d.document)||score<2.4||!enoughPartial)continue;partial.push({document:d.document,score,terms,partial:true});continue}
  if(generic(d.document))score-=6;if(score<.9)continue;full.push({document:d.document,score,terms,partial:false});
 }
 const byScore=(a,b)=>b.score-a.score||String(a.document.title).localeCompare(String(b.document.title));
 return [...full.sort(byScore),...partial.sort(byScore)].slice(0,30)
}
function resultCard(item){
 const href=safeUrl(item.document.url);if(!href)return null;const article=document.createElement("article");
 article.className=category==="images"?"result result-image":"result";
 if(category==="images"&&item.document.images?.length){const src=safeUrl(item.document.images[0].imageUrl);if(src){const image=document.createElement("img");image.src=src;image.alt=item.document.images[0].alt||"";image.loading="lazy";image.referrerPolicy="no-referrer";article.append(image)}}
 const domain=document.createElement("div");domain.className="result-url";const parsed=new URL(href);domain.textContent=parsed.hostname.replace(/^www\./,"")+parsed.pathname.replace(/\/$/,"");
 const link=document.createElement("a");link.href=href;link.textContent=item.document.title||href;
 article.append(domain,link);
 const published=item.document.publishedAt||"";
 const crawled=item.document.crawledAt||"";
 if(published){const date=document.createElement("time");date.className="result-date";date.dateTime=published;date.textContent=formatDate(published);article.append(date)}
 else if(crawled){const date=document.createElement("time");date.className="result-date";date.dateTime=crawled;date.textContent="Rastreado el "+formatDate(crawled);article.append(date)}
 const snippetText=matchingSnippet(item.document,item.terms||tokens(input.value));
 if(snippetText){const snippet=document.createElement("p");snippet.textContent=snippetText;article.append(snippet)}return article
}
function formatDate(value){const parsedDate=new Date(value);return Number.isNaN(parsedDate.getTime())?String(value):new Intl.DateTimeFormat("es-MX",{day:"numeric",month:"short",year:"numeric"}).format(parsedDate)}
function matchingSnippet(document,terms){
 const source=String(document.content||document.description||"").replace(/\s+/g," ").trim();
 if(!source)return "";
 const folded=normalize(source);
 let at=-1;
 for(const term of terms||[]){const found=folded.indexOf(term);if(found>=0&&(at<0||found<at))at=found}
 if(at<0)return source.slice(0,240);
 const start=Math.max(0,at-80);
 return (start?"…":"")+source.slice(start,start+260).trim()+(start+260<source.length?"…":"");
}
async function runSearch(updateUrl=true){
 const query=input.value.trim();if(!query)return;
 const directUrl=directWebUrl(query);if(directUrl){openBrowser(directUrl);return}
 closeBrowserView();results.hidden=false;
 document.body.classList.add("searching");
 if(!searchRoute){
  const destination=new URL(assetRoot+"search/",location.href);
  if(!destination.pathname.endsWith("/"))destination.pathname+="/";
  destination.searchParams.set("q",query);
  if(category!=="general")destination.searchParams.set("category",category);
  location.assign(destination.toString());
  return;
 }
 if(updateUrl)history.pushState({query,category},"","?q="+encodeURIComponent(query)+(category==="general"?"":"&category="+category));
 tools.hidden=false;newsSection.hidden=true;results.replaceChildren();status.textContent="Buscando en el índice de Linden…";
 tabs.forEach(t=>t.setAttribute("aria-pressed",String(t.dataset.category===category)));
 try{const documents=await loadIndex(),matches=rank(query,documents,category==="images"),fragment=document.createDocumentFragment();
 const full=matches.filter(item=>!item.partial),partial=matches.filter(item=>item.partial);
 for(const item of full){const card=resultCard(item);if(card)fragment.append(card)}
 if(partial.length){const heading=document.createElement("h2");heading.className="partial-heading";heading.textContent=full.length?"Coincidencias parciales":"Solo hay coincidencias parciales";fragment.append(heading);for(const item of partial){const card=resultCard(item);if(card){card.classList.add("result-partial");fragment.append(card)}}}
 if(matches.length){results.replaceChildren(fragment);status.textContent=full.length+" resultados · "+partial.length+" parciales · Índice propio de Linden · "+documents.length.toLocaleString("es-MX")+" páginas"}
 else{const box=document.createElement("div");box.className="empty-state";const title=document.createElement("h2");title.textContent="Todavía no hay coincidencias";const copy=document.createElement("p");copy.textContent="Linden solo muestra páginas que su propio rastreador incorporó al índice. No consulta buscadores externos.";box.append(title,copy);results.replaceChildren(box);status.textContent="0 resultados · Índice propio de Linden · "+documents.length.toLocaleString("es-MX")+" páginas"}
 }catch(error){status.textContent=error.message||"No se pudo consultar el índice de Linden";const message=document.createElement("p");message.className="search-error";message.textContent="El índice propio no está disponible todavía. Intenta de nuevo cuando termine la actualización.";results.replaceChildren(message)}
}
function safeHttpUrl(value){return safeUrl(value)}
function makeNewsCard(story){
 const destination=safeHttpUrl(story.link);if(!destination)return null;const article=document.createElement("article");article.className="news-card";
 const link=document.createElement("a");link.href=destination;
 const imageUrl=safeHttpUrl(story.image);if(imageUrl){const image=document.createElement("img");image.className="news-image";image.src=imageUrl;image.alt="";image.loading="lazy";image.referrerPolicy="no-referrer";link.append(image)}
 const copy=document.createElement("div");copy.className="news-copy";const meta=document.createElement("div");meta.className="news-meta";
 const label=document.createElement("span");label.textContent=story.label||story.category||"Actualidad";const date=document.createElement("span");date.className="news-date";
 const parsed=new Date(story.date);date.textContent=Number.isNaN(parsed.getTime())?"":new Intl.DateTimeFormat("es-MX",{day:"numeric",month:"short"}).format(parsed);meta.append(label,date);
 const title=document.createElement("h3");title.textContent=story.title||"";copy.append(meta,title);
 if(story.description){const description=document.createElement("p");description.textContent=story.description;copy.append(description)}
 link.append(copy);article.append(link);return article
}
async function loadNews(){try{const response=await fetch(assetRoot+"news.json",{headers:{Accept:"application/json"},cache:"no-cache"});if(!response.ok)throw Error();const payload=await response.json();if(!Array.isArray(payload.stories))throw Error();
 const fragment=document.createDocumentFragment(),seen=new Set();for(const story of payload.stories){const url=safeHttpUrl(story.link);if(!story.title||!url||seen.has(url))continue;seen.add(url);const card=makeNewsCard(story);if(card)fragment.append(card);if(seen.size===8)break}
 if(!fragment.childElementCount)throw Error();newsList.replaceChildren(fragment)
 }catch{const message=document.createElement("p");message.className="news-empty";message.textContent="Las noticias no están disponibles en este momento.";newsList.replaceChildren(message)}}
form.addEventListener("submit",e=>{e.preventDefault();runSearch()});
tabs.forEach(tab=>tab.addEventListener("click",()=>{category=tab.dataset.category;runSearch()}));
results.addEventListener("click",openPageLink);newsList.addEventListener("click",openPageLink);
addressForm.addEventListener("submit",e=>{e.preventDefault();openAddressOrSearch(addressInput.value)});
browserBackButton.addEventListener("click",()=>history.back());
browserForwardButton.addEventListener("click",()=>history.forward());
browserReloadButton.addEventListener("click",()=>{if(currentBrowserUrl){browserFrame.hidden=false;readerView.hidden=true;browserFrame.src=currentBrowserUrl}});
browserHomeButton.addEventListener("click",()=>location.assign(appRootUrl().toString()));
browserExternalButton.addEventListener("click",()=>{if(currentBrowserUrl)window.open(currentBrowserUrl,"_blank","noopener,noreferrer")});
browserReaderButton.addEventListener("click",showIndexedText);
readerLiveButton.addEventListener("click",()=>{if(!currentBrowserUrl)return;readerView.hidden=true;browserFrame.hidden=false;browserFrame.src=currentBrowserUrl});
browserFrame.addEventListener("load",()=>{if(currentBrowserUrl)browserStatus.textContent="La vista interna depende de que el sitio permita marcos externos. El historial del visor controla las páginas abiertas desde Linden; no puede inspeccionar el historial privado de cada sitio externo. Si ves una pantalla vacía, usa el texto indexado o abre el sitio fuera de Linden."});
window.addEventListener("popstate",()=>{const p=new URLSearchParams(location.search),url=safeUrl(p.get("url"));if(url){openBrowser(url,false);return}closeBrowserView();input.value=p.get("q")||"";category=p.get("category")==="images"?"images":"general";if(input.value)runSearch(false);else{tools.hidden=true;results.hidden=true;results.replaceChildren();newsSection.hidden=false;document.body.classList.remove("searching")}});
const params=new URLSearchParams(location.search);input.value=params.get("q")||"";category=params.get("category")==="images"?"images":"general";
tabs.forEach(t=>t.setAttribute("aria-pressed",String(t.dataset.category===category)));
void loadNews();const initialUrl=safeUrl(params.get("url"));if(initialUrl)openBrowser(initialUrl,false);else if(input.value)runSearch(false);else results.hidden=true;
if("serviceWorker"in navigator&&window.isSecureContext)navigator.serviceWorker.register(assetRoot+"sw.js",{scope:assetRoot}).catch(()=>{});
})();