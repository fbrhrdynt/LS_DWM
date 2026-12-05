(() => {
  let pending, timer, sequence = 0, small;
  const status = document.createElement('p');
  status.className = 'table-feedback'; status.setAttribute('role', 'status');
  document.body.append(status);
  const scope = url => { const value=new URL(url); for(const key of ['q','sort','size','page','status'])value.searchParams.delete(key);value.searchParams.sort();return value.pathname+'?'+value.searchParams; };
  function renderSmall(url, push) {
    const list=document.querySelector('[data-small-table]');
    const form=document.querySelector('[data-small-controls]');
    if(!list || !form)return false;
    if(!small || small.list!==list) {
      const rows=[...list.querySelectorAll('tbody > tr,.management-row')];
      const empty=document.createElement('p');empty.className='empty-state';empty.textContent='No records match these filters.';empty.hidden=true;list.after(empty);
      small={list,rows,empty,scope:scope(location.href),search:rows.map(row=>[...row.querySelectorAll('.record-primary,.record-secondary,.management-main')].map(cell=>cell.textContent).join(' ').toLocaleLowerCase()),names:rows.map(row=>(row.querySelector('strong,.project-link')?.textContent || row.textContent).trim())};
    }
    if(scope(url)!==small.scope)return false;
    const query=(url.searchParams.get('q') || '').trim().toLocaleLowerCase();
    const state=url.searchParams.get('status') || '';
    const sort=url.searchParams.get('sort') || 'newest';
    const size=[5,10,25,50,100].includes(Number(url.searchParams.get('size'))) ? Number(url.searchParams.get('size')) : 10;
    const matches=small.rows.map((row,index)=>({row,index})).filter(({row,index})=>small.search[index].includes(query) && (!state || row.dataset.status===state));
    matches.sort((a,b)=>sort==='asc' || sort==='desc' ? (small.names[a.index].localeCompare(small.names[b.index],undefined,{numeric:true})*(sort==='desc'?-1:1) || a.index-b.index) : (sort==='oldest'?-1:1)*(a.index-b.index));
    const pages=Math.max(1,Math.ceil(matches.length/size));
    const page=Math.min(pages,Math.max(1,parseInt(url.searchParams.get('page'),10)||1));
    const visible=new Set(matches.slice((page-1)*size,page*size).map(({row})=>row));
    small.rows.forEach(row=>{row.hidden=!visible.has(row);});matches.forEach(({row})=>row.parentElement.append(row));
    small.empty.hidden=matches.length>0;
    document.querySelectorAll('[data-table-count]').forEach(el=>{el.textContent=matches.length;});
    for(const name of ['q','sort','size','status']) {const control=form.elements.namedItem(name);if(control)control.value=url.searchParams.get(name) || ({sort:'newest',size:'10'})[name] || '';}
    const pager=document.querySelector('[data-table-pagination]');
    if(pager){pager.replaceChildren();const summary=document.createElement('span');summary.setAttribute('role','status');summary.textContent=`${matches.length} records · Page ${page} of ${pages}`;pager.append(summary);for(const [label,target]of [['Previous',page-1],['Next',page+1]])if(target>=1 && target<=pages){const link=document.createElement('a');link.className='secondary-button';link.textContent=label;const destination=new URL(url);destination.searchParams.set('page',target);link.href=destination;pager.append(link);}}
    if(push && String(url)!==location.href)history.pushState(null,'',url);
    document.querySelector('main')?.removeAttribute('aria-busy');status.textContent='Results updated.';
    return true;
  }
  async function update(url, push = true) {
    document.dispatchEvent(new Event('mudaxis:navigate'));
    clearTimeout(timer);
    pending?.abort();
    const request = ++sequence;
    if(renderSmall(url,push))return;
    pending = new AbortController();
    const main = document.querySelector('main');
    const active = document.activeElement;
    const activeForm = active?.closest('[data-instant-filter]');
    const focus = active?.name && activeForm ? {name:active.name, form:[...document.querySelectorAll('[data-instant-filter]')].indexOf(activeForm), start:active.selectionStart, end:active.selectionEnd} : null;
    main?.setAttribute('aria-busy', 'true');
    status.textContent = 'Updating results…';
    try {
      const response = await fetch(url, {signal:pending.signal, headers:{'X-Requested-With':'XMLHttpRequest'}, cache:'no-store'});
      if (response.redirected && new URL(response.url).pathname === '/login') { location.assign(response.url); return; }
      if (!response.ok) throw new Error('Unable to update results. Try again.');
      const documentNext = new DOMParser().parseFromString(await response.text(), 'text/html');
      if (request !== sequence) return;
      const next = documentNext.querySelector('main');
      if (!next) throw new Error('Unable to update results. Try again.');
      main.replaceWith(next);
      small=null;
      next.id = 'mainContent';
      next.querySelectorAll('.table-wrap,.table-scroll').forEach(el => { el.tabIndex=0; el.setAttribute('role','region'); el.setAttribute('aria-label','Scrollable data table'); });
      if (push && String(url) !== location.href) history.pushState(null, '', url);
      if (focus) {
        const form = next.querySelectorAll('[data-instant-filter]')[focus.form];
        const target = [...(form?.querySelectorAll('[name]') || [])].find(el => el.name === focus.name);
        target?.focus({preventScroll:true});
        if (target && focus.start !== null && ['search','text'].includes(target.type)) target.setSelectionRange(focus.start,focus.end);
      }
      status.textContent = 'Results updated.';
    } catch (error) {
      if (error.name !== 'AbortError' && request === sequence) status.textContent = error.message;
    } finally {
      if (request === sequence) document.querySelector('main')?.removeAttribute('aria-busy');
    }
  }
  function filter(form) {
    if (!form.checkValidity()) return;
    const url = new URL(form.getAttribute('action') || location.pathname, location.origin);
    for (const [name,value] of new FormData(form)) if (value) url.searchParams.append(name,value);
    update(url);
  }
  document.addEventListener('input', event => {
    const form = event.target.closest('[data-instant-filter]');
    if (!form || !['search','text'].includes(event.target.type)) return;
    clearTimeout(timer); pending?.abort(); ++sequence;
    timer = setTimeout(() => filter(form), 300);
  });
  document.addEventListener('change', event => {
    const form = event.target.closest('[data-instant-filter]');
    if (form && !['search','text'].includes(event.target.type)) filter(form);
  });
  document.addEventListener('submit', event => {
    if (event.target.matches('[data-instant-filter]')) { event.preventDefault(); filter(event.target); }
  });
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-table-pagination] a,[data-instant-link]');
    if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.button === 0) { event.preventDefault(); update(new URL(link.href)); }
  });
  window.addEventListener('popstate', () => { if (document.querySelector('[data-instant-filter],[data-table-pagination]')) update(new URL(location.href),false); });
})();
