for (const form of document.querySelectorAll('form[data-operation]')) {
  form.addEventListener('submit', () => {
    const button = form.querySelector('button[type="submit"]');
    if (button) { button.disabled = true; button.textContent = form.dataset.operation; }
    const status = form.querySelector('[role="status"]');
    if (status) status.textContent = form.dataset.operation;
    form.setAttribute('aria-busy', 'true');
  });
}

(() => {
  const form=document.querySelector('[data-backup-create]'); if(!form)return;
  const feedback=document.querySelector('#backup-feedback'),body=document.querySelector('#backup-history');
  let page=1,pages=1,busy=false;
  const date=value=>value?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value))+' WIB':'Not verified';
  const names={success:'Success',failed:'Failed',uploaded:'Uploaded',pending:'Pending',running:'Pending',unavailable:'Unavailable'};
  function badge(value){const span=document.createElement('span');span.className='status-badge';span.textContent=names[value]||'Pending';return span;}
  async function history(){
    const response=await fetch(`/settings/system/backups?page=${page}`,{headers:{Accept:'application/json'},cache:'no-store'});
    if(!response.ok)throw Error('Could not load backup history. Refresh to try again.');
    const data=await response.json();page=data.page;pages=data.pages;body.replaceChildren();
    document.querySelector('#backup-empty').hidden=data.total>0;
    document.querySelector('#backup-page').textContent=`Page ${page} of ${pages} · ${data.total} backups`;
    document.querySelector('#backup-previous').disabled=busy||page<=1;
    document.querySelector('#backup-next').disabled=busy||page>=pages;
    for(const item of data.history){
      const row=document.createElement('tr');
      for(const content of [date(item.startedAt),item.bytes?`${(item.bytes/1024/1024).toFixed(2)} MB`:'Unavailable',badge(item.status),badge(item.remoteStatus),item.status==='success'?`Local verified. ${item.remoteVerifiedAt?'Remote SHA-256 verified '+date(item.remoteVerifiedAt):item.remoteError||'Remote not verified.'}`:item.error||'In progress']){
        const cell=document.createElement('td');if(content instanceof Node)cell.append(content);else cell.textContent=content;row.append(cell);
      }
      const actions=document.createElement('td');
      if(item.status==='success'){
        const link=document.createElement('a');link.className='secondary-button';link.textContent='Download Backup';link.href=`/settings/system/backups/${encodeURIComponent(item.id)}/download`;actions.append(link);
        if(item.remoteStatus!=='uploaded'){
          const retry=document.createElement('button');retry.type='button';retry.className='secondary-button';retry.textContent='Retry Remote Upload';retry.disabled=busy;
          retry.addEventListener('click',()=>operate(`/settings/system/backups/${encodeURIComponent(item.id)}/retry`));actions.append(retry);
        }
      }
      row.append(actions);body.append(row);
    }
  }
  async function operate(url){
    if(busy)return;busy=true;feedback.textContent='Creating or verifying backup. Keep this page open.';
    form.querySelector('button').disabled=true;body.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{
      const response=await fetch(url,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({_csrf:form.elements._csrf.value})});
      const data=await response.json().catch(()=>({error:'Request failed. Check history before retrying.'}));
      if(!response.ok)throw Error(data.error||'Request failed.');
      feedback.textContent=`Local backup: ${names[data.status]||data.status}. Remote backup: ${names[data.remoteStatus]||data.remoteStatus}. ${data.remoteError||''}`;
      document.querySelector('#backup-local').textContent=names[data.status]||data.status;page=1;
    }catch(error){feedback.textContent=error.message;}
    finally{busy=false;form.querySelector('button').disabled=false;try{await history();}catch(error){feedback.textContent=error.message;}}
  }
  form.addEventListener('submit',event=>{event.preventDefault();event.stopImmediatePropagation();operate(form.action);});
  document.querySelector('#backup-previous').addEventListener('click',()=>{page--;history().catch(e=>feedback.textContent=e.message);});
  document.querySelector('#backup-next').addEventListener('click',()=>{page++;history().catch(e=>feedback.textContent=e.message);});
  history().catch(e=>feedback.textContent=e.message);
})();
