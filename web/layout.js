"use strict";

const commandTabs = [...$('commandTabs').querySelectorAll('[role=tab]')];

function switchTools(tab, focus = false) {
 const changed = tab.getAttribute('aria-selected') !== 'true';
 for (const button of commandTabs) {
  const active = button === tab;
  button.setAttribute('aria-selected', active);
  button.tabIndex = active ? 0 : -1;
  $(button.getAttribute('aria-controls')).hidden = !active;
 }
 if (changed && mode) {
  cancelGesture();
  setMode('');
 }
 if (focus) tab.focus();
}
commandTabs.forEach(tab => {
 tab.addEventListener('click', () => switchTools(tab));
});
$('commandTabs').addEventListener('keydown', event => {
 const index = commandTabs.indexOf(event.target);
 if (index < 0) return;
 const last = commandTabs.length - 1;
 const next = {ArrowLeft:(index + last) % commandTabs.length,
  ArrowRight:(index + 1) % commandTabs.length, Home:0, End:last}[event.key];
 if (next === undefined) return;
 event.preventDefault();
 switchTools(commandTabs[next], true);
});

document.querySelectorAll('[data-invoke]').forEach(button => {
 button.addEventListener('click', () => $(button.dataset.invoke).click());
});
$('togglePages').onclick = () => {
 const sidebar = $('sidebar');
 sidebar.hidden = !sidebar.hidden;
 sidebar.parentElement.classList.toggle('pages-hidden', sidebar.hidden);
 for (const id of ['togglePages','sidebarShortcut']) $(id).setAttribute('aria-expanded', !sidebar.hidden);
};
