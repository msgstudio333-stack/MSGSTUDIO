(() => {
  document.querySelectorAll('[data-year]').forEach(node => node.textContent = new Date().getFullYear());
  if (!window.IntersectionObserver || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    }
  }, { threshold: .08 });
  document.querySelectorAll('[data-contact-reveal]').forEach(node => observer.observe(node));
  document.documentElement.classList.add('contact-motion');
})();
