(() => {
  const SEL = '.view-item, .table-item, .data-tab, .widgets-table tr.clickable, .liste-fiches .card, .schema-type.ref';
  function marquer(){
    document.querySelectorAll(SEL).forEach(n => {
      if(!n.hasAttribute('tabindex')){ n.tabIndex = 0; if(n.tagName !== 'TR') n.setAttribute('role', 'button'); }
      if(n.matches('.view-item, .table-item, .data-tab')){
        const a = n.classList.contains('active');
        if(a !== (n.getAttribute('aria-current') === 'true')){ if(a) n.setAttribute('aria-current', 'true'); else n.removeAttribute('aria-current'); }
      }
    });
  }
  let prevu = false;
  new MutationObserver(() => { if(prevu) return; prevu = true; requestAnimationFrame(() => { prevu = false; marquer(); }); })
    .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  document.addEventListener('keydown', e => {
    if((e.key !== 'Enter' && e.key !== ' ') || !e.target.matches || !e.target.matches(SEL + ', #dropzone')) return;
    e.preventDefault(); e.target.click();
  });
  marquer();
})();
