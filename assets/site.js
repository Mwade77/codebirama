/* Menu mobile et boutons « Copier » du site Codebirama */
{
  const btn = document.querySelector('.menu');
  const nav = document.querySelector('.nav');
  if (btn && nav) {
    btn.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  for (const pre of document.querySelectorAll('.code pre')) {
    const b = document.createElement('button');
    b.className = 'copy';
    b.type = 'button';
    b.textContent = 'Copier';
    b.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pre.innerText);
        b.textContent = 'Copié !';
      } catch (e) {
        b.textContent = 'Sélectionnez le texte';
      }
      setTimeout(() => { b.textContent = 'Copier'; }, 2000);
    });
    pre.parentElement.appendChild(b);
  }
}
