(() => {
  let active = null, counter = 0;
  const items = panel => [...panel.querySelectorAll('a[href],button:not(:disabled)')].filter(el => !el.hidden);
  function close(focus = false) {
    if (!active) return;
    const {host, trigger, panel} = active;
    active = null;
    panel.hidden = true;
    panel.removeAttribute('style');
    host.append(panel);
    host.open = false;
    trigger.setAttribute('aria-expanded', 'false');
    if (focus && trigger.isConnected) trigger.focus({preventScroll:true});
  }
  function position() {
    if (!active) return;
    const {trigger,panel}=active;
    if (!trigger.isConnected || !trigger.getClientRects().length) { close(); return; }
    const r=trigger.getBoundingClientRect(), viewport=window.visualViewport;
    const left=viewport?.offsetLeft || 0, top=viewport?.offsetTop || 0;
    const width=viewport?.width || innerWidth, height=viewport?.height || innerHeight;
    const header=document.querySelector('.topbar,header');
    const ceiling=Math.max(top+8,header ? header.getBoundingClientRect().bottom+8 : 0);
    panel.style.maxWidth=`${width-16}px`;
    const below=top+height-r.bottom-8, above=r.top-ceiling-4;
    const up=below<panel.scrollHeight && above>below;
    panel.style.maxHeight=`${Math.max(44,up?above:below)}px`;
    panel.style.left=`${Math.max(left+8,Math.min(r.right-panel.offsetWidth,left+width-panel.offsetWidth-8))}px`;
    panel.style.top=`${up?Math.max(ceiling,r.top-panel.offsetHeight-4):Math.max(ceiling,r.bottom+4)}px`;
  }
  function prepare(host) {
    const trigger=host.querySelector('summary'),panel=host.querySelector('.action-menu-content');
    if(!trigger||!panel)return;
    if(!panel.id)panel.id=`action-menu-${++counter}`;
    trigger.setAttribute('role','button'); trigger.setAttribute('aria-controls',panel.id);
    trigger.setAttribute('aria-expanded','false'); panel.hidden=true; host.open=false;
    return {host,trigger,panel};
  }
  function open(host, focus=false) {
    close(); const entry=prepare(host); if(!entry)return;
    active=entry; entry.host.open=true; entry.trigger.setAttribute('aria-expanded','true');
    entry.panel.classList.add('action-menu-portal'); entry.panel.hidden=false;
    document.body.append(entry.panel); position();
    if(focus)items(entry.panel)[0]?.focus();
  }
  document.querySelectorAll('.action-menu').forEach(prepare);
  document.addEventListener('click',event=>{
    const trigger=event.target.closest('.action-menu > summary');
    if(trigger){ event.preventDefault(); active?.trigger===trigger?close():open(trigger.parentElement); return; }
    if(active && event.target.closest('a[href],button') && active.panel.contains(event.target))close();
  });
  document.addEventListener('pointerdown',event=>{ if(active&&!active.panel.contains(event.target)&&!active.trigger.contains(event.target))close(); });
  document.addEventListener('focusin',event=>{ if(active&&!active.panel.contains(event.target)&&event.target!==active.trigger)close(); });
  document.addEventListener('keydown',event=>{
    const trigger=event.target.closest('.action-menu > summary');
    if(trigger&&['Enter',' ','ArrowDown','ArrowUp'].includes(event.key)){
      event.preventDefault();
      if(['Enter',' '].includes(event.key)&&active?.trigger===trigger)close(true);
      else {open(trigger.parentElement,true); if(event.key==='ArrowUp')items(active.panel).at(-1)?.focus();}
      return;
    }
    if(!active)return;
    if(event.key==='Escape'){event.preventDefault();close(true);}
    else if(event.key==='Tab') { const target=active.trigger; close(); target.focus({preventScroll:true}); }
    else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
      event.preventDefault(); const list=items(active.panel),index=list.indexOf(document.activeElement);
      const next=event.key==='Home'?0:event.key==='End'?list.length-1:(index+(event.key==='ArrowDown'?1:-1)+list.length)%list.length;
      list[next]?.focus();
    }
  });
  window.addEventListener('resize',position);
  window.visualViewport?.addEventListener('resize',position);
  window.visualViewport?.addEventListener('scroll',position);
  document.addEventListener('scroll',event=>{if(active&&!active.panel.contains(event.target))position();},true);
  document.addEventListener('submit',()=>close());
  document.addEventListener('mudaxis:navigate',()=>close());
  window.addEventListener('pagehide',()=>close());
  window.addEventListener('popstate',()=>close());
  new MutationObserver(()=>{if(active&&!active.trigger.isConnected)close();}).observe(document.body,{childList:true,subtree:true});
})();
