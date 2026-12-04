/* Tahadi workspace recovery: save and restore the last working state per page. */
(function(){
  "use strict";
  if(window.__tahadiWorkspaceRecoveryV2)return;
  window.__tahadiWorkspaceRecoveryV2=true;
  let path=location.pathname;
  while(path.length>1&&path.endsWith("/"))path=path.slice(0,-1);
  const key="tahadi_workspace_v2:"+path;
  const skip=new Set(["password","file","hidden","submit","button","reset"]);
  const dirty=new WeakSet();
  let restoring=false,timer=0;
  const safe=fn=>{try{fn()}catch(e){console.warn("[Tahadi workspace]",e)}};
  // Expand every textarea to show its complete content while typing.
  function fitTextarea(el){
    if(!el||el.tagName!=="TEXTAREA")return;
    el.style.overflowY="hidden";
    el.style.height="auto";
    el.style.height=Math.max(el.scrollHeight,el.offsetHeight?0:el.scrollHeight)+"px";
  }
  function scanTextareas(root){
    if(!root)return;
    if(root.matches&&root.matches("textarea"))fitTextarea(root);
    if(root.querySelectorAll)root.querySelectorAll("textarea").forEach(fitTextarea);
  }
  document.addEventListener("input",e=>fitTextarea(e.target),true);
  document.addEventListener("change",e=>fitTextarea(e.target),true);
  window.addEventListener("resize",()=>scanTextareas(document));
  const textareaObserver=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{
    if(node.nodeType===1)scanTextareas(node);
  })));
  textareaObserver.observe(document.documentElement,{childList:true,subtree:true});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>scanTextareas(document),{once:true});
  else scanTextareas(document);
  function save(){
    if(restoring)return;
    safe(()=>{
      const fields=[];
      document.querySelectorAll("input,select,textarea").forEach((el,index)=>{
        const type=(el.type||"").toLowerCase();
        if(skip.has(type)||el.id==="tahadi_teacher_token"||el.name==="password"||el.disabled)return;
        fields.push({id:el.id||"",name:el.name||"",index,type,
          value:(type==="checkbox"||type==="radio")?!!el.checked:el.value,
          selectedIndex:el.tagName==="SELECT"?el.selectedIndex:null});
      });
      const views=[...document.querySelectorAll(".view")];
      const active=views.find(v=>v.classList.contains("active")||getComputedStyle(v).display!=="none");
      const pages=[...document.querySelectorAll(".page")];
      const activePage=pages.find(p=>!p.hidden&&getComputedStyle(p).display!=="none");
      const details=[];
      document.querySelectorAll("details").forEach((el,i)=>{if(el.open)details.push(el.id||"@"+i)});
      localStorage.setItem(key,JSON.stringify({at:Date.now(),url:location.href,view:active?.id||"",page:activePage?.id||"",scrollX,scrollY,fields,details,activeControls:[...document.querySelectorAll("[aria-selected=true],[aria-pressed=true]")].map(el=>({id:el.id||"",name:el.getAttribute("name")||"",value:el.getAttribute("aria-selected")!==null?"selected":"pressed"}))}));
    });
  }
  function queue(){clearTimeout(timer);timer=setTimeout(save,250)}
  function markDirty(event){
    const el=event.target;
    if(el&&el.matches&&el.matches("input,select,textarea")){
      const type=(el.type||"").toLowerCase();
      if(!skip.has(type)&&el.id!=="tahadi_teacher_token")dirty.add(el);
    }
    queue();
  }
  document.addEventListener("input",markDirty,true);
  document.addEventListener("change",markDirty,true);
  document.addEventListener("click",()=>setTimeout(save,400),true);
  document.addEventListener("submit",event=>{
    const form=event.target;
    if(form&&form.querySelectorAll)form.querySelectorAll("input,select,textarea").forEach(el=>dirty.delete(el));
    setTimeout(save,500);
  },true);
  window.addEventListener("scroll",queue,{passive:true});
  window.addEventListener("pagehide",save);
  window.addEventListener("beforeunload",save);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)save()});
  function restore(){
    let state=null;
    safe(()=>{state=JSON.parse(localStorage.getItem(key)||"null")});
    if(!state||Date.now()-Number(state.at||0)>7*86400000)return;
    restoring=true;
    safe(()=>{
      (state.fields||[]).forEach(item=>{
        let el=item.id?document.getElementById(item.id):null;
        if(!el&&item.name)el=[...document.getElementsByName(item.name)][0]||null;
        if(!el&&!item.id&&!item.name)el=document.querySelectorAll("input,select,textarea")[item.index]||null;
        if(!el||el.disabled)return;
        if(item.type==="checkbox"||item.type==="radio")el.checked=!!item.value;
        else if(el.tagName==="SELECT"&&Number.isInteger(item.selectedIndex)&&item.selectedIndex>=0&&item.selectedIndex<el.options.length)el.selectedIndex=item.selectedIndex;
        else if("value" in el)el.value=item.value??"";
      });
      /* Restoring select.value does not fire change handlers. Re-run the lesson form's dependent-field logic after every saved value is restored. */
      const isTeacherMainApp=!!document.getElementById("homeView")&&!!document.getElementById("electronicTestsView")&&!!document.getElementById("loginView");
      if(isTeacherMainApp){
        ["lessonCategory","lessonType","lessonLevel"].forEach(id=>{
          const control=document.getElementById(id);
          if(control)control.dispatchEvent(new Event("change",{bubbles:true}));
        });
      }
      (state.activeControls||[]).forEach(item=>{const el=item.id?document.getElementById(item.id):item.name?document.querySelector('[name="'+CSS.escape(item.name)+'"]'):null;if(el)el.setAttribute(item.value==="selected"?"aria-selected":"aria-pressed","true")});
      (state.details||[]).forEach(id=>{
        const el=id.startsWith("@")?document.querySelectorAll("details")[Number(id.slice(1))]:document.getElementById(id);
        if(el&&el.tagName==="DETAILS")el.open=true;
      });
      // index.html and student-space.html have dedicated restorers; avoid competing with them.
      const isTeacherMainApp=!!document.getElementById("homeView")&&!!document.getElementById("electronicTestsView")&&!!document.getElementById("loginView");
      const isStudentApp=path.endsWith("/student-space.html");
      // صفحة أسئلة الأستاذة لها مستعيد متخصص يحفظ تبويب القائمة والسؤال المفتوح؛
      // لا تسمح للمستعيد العام بتغيير الصفحة بعد استعادتها.
      const isTeacherQuestions=path.endsWith("/teacher-questions.html");
      const isDedicated=isTeacherMainApp||isStudentApp||isTeacherQuestions;
      if(!isDedicated){
        if(state.page){
          const page=document.getElementById(state.page);
          if(page&&page.classList.contains("page")){
            document.querySelectorAll(".page").forEach(item=>item.hidden=item!==page);
          }
        }
        const restoreScroll=()=>window.scrollTo({left:Math.max(0,Number(state.scrollX)||0),top:Math.max(0,Number(state.scrollY)||0),behavior:"auto"});
        requestAnimationFrame(()=>requestAnimationFrame(restoreScroll));
        setTimeout(restoreScroll,450);
      }
    });
    setTimeout(()=>{restoring=false},1300);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>setTimeout(restore,1100),{once:true});
  else setTimeout(restore,1100);
})();