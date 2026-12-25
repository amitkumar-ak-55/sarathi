(function () {
  const errorEl = document.getElementById('error');
  const retryBtn = document.getElementById('retryBtn');
  let userTried = false;

  function attempt() {
    userTried = true;
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then((stream) => {
        stream.getTracks().forEach(function (t) { t.stop(); });
        chrome.runtime.sendMessage({ type: 'MIC_PERMISSION_GRANTED' });
        window.close();
      })
      .catch((err) => {
        errorEl.textContent = err.message || 'Microphone access was denied or unavailable.';
        errorEl.style.display = 'block';
        retryBtn.style.display = 'inline-block';
        if (!userTried) {
          userTried = true;
        }
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    attempt();
    retryBtn.addEventListener('click', attempt);
  });
})();
