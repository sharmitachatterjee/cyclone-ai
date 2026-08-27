document.addEventListener('DOMContentLoaded', () => {
  const timestamp = document.querySelector('[data-timestamp]');
  if (timestamp) timestamp.textContent = new Date().toLocaleString();
});
