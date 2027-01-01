(function () {
  'use strict';

  let audioCtx = null;
  let soundEnabledGetter = () => true;

  function getContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function tone(ctx, startOffset, duration, freqStart, freqEnd, peakGain, type) {
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.008, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.012);
  }

  function playSound(kind, force) {
    if (!force && !soundEnabledGetter()) return;
    try {
      const ctx = getContext();
      if (!ctx) return;

      if (kind === 'click') {
        tone(ctx, 0, 0.028, 560, 340, 0.042, 'triangle');
      } else if (kind === 'stepUp') {
        tone(ctx, 0, 0.045, 520, 680, 0.042, 'sine');
      } else if (kind === 'stepDown') {
        tone(ctx, 0, 0.045, 440, 320, 0.036, 'triangle');
      } else if (kind === 'add') {
        tone(ctx, 0, 0.055, 440, 640, 0.048, 'sine');
      } else if (kind === 'check') {
        tone(ctx, 0, 0.075, 587.33, 620, 0.052, 'sine');
        tone(ctx, 0.045, 0.11, 880, 880, 0.048, 'sine');
      } else if (kind === 'uncheck') {
        tone(ctx, 0, 0.06, 420, 300, 0.038, 'triangle');
      } else if (kind === 'completeAll') {
        // %100 tamamlama hafif kutlama melodisi
        tone(ctx, 0, 0.1, 523.25, 523.25, 0.055, 'sine');
        tone(ctx, 0.07, 0.11, 659.25, 659.25, 0.058, 'sine');
        tone(ctx, 0.14, 0.13, 783.99, 783.99, 0.06, 'sine');
        tone(ctx, 0.22, 0.24, 1046.5, 1046.5, 0.055, 'sine');
      } else if (kind === 'timerDone') {
        tone(ctx, 0, 0.14, 659.25, 659.25, 0.065, 'sine');
        tone(ctx, 0.16, 0.14, 880, 880, 0.065, 'sine');
        tone(ctx, 0.34, 0.26, 1046.5, 1046.5, 0.06, 'sine');
      } else if (kind === 'delete') {
        tone(ctx, 0, 0.075, 250, 140, 0.042, 'triangle');
      }
    } catch (err) {
      // Ses engellenirse sessizce devam et
    }
  }

  function spawnRipple(target, event) {
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 1.65;
    const isKeyboardClick = !event || (event.clientX === 0 && event.clientY === 0);
    const x = isKeyboardClick ? rect.width / 2 : event.clientX - rect.left;
    const y = isKeyboardClick ? rect.height / 2 : event.clientY - rect.top;

    const ripple = document.createElement('span');
    ripple.className = 'click-ripple';
    ripple.style.width = `${size}px`;
    ripple.style.height = `${size}px`;
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
    target.appendChild(ripple);
    setTimeout(() => ripple.remove(), 440);
  }

  // Hafif, zarif %100 tamamlama konfeti animasyonu
  function launchConfetti(anchorEl) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.className = 'confetti-canvas';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    document.body.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.remove();
      return;
    }
    ctx.scale(dpr, dpr);

    let originX = w / 2;
    let originY = h * 0.35;
    if (anchorEl) {
      const r = anchorEl.getBoundingClientRect();
      originX = r.left + r.width / 2;
      originY = r.top + r.height / 2;
    }

    const colors = ['#22c55e', '#38bdf8', '#eab308', '#a78bfa', '#34d399', '#f8fafc'];
    const count = 48;
    const particles = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 2.8 + Math.random() * 5.2;
      particles.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.4,
        size: 4 + Math.random() * 4,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.24,
        shape: i % 3 === 0 ? 'circle' : 'rect',
        alpha: 1
      });
    }

    const startTime = performance.now();
    const duration = 1250;

    function frame(now) {
      const elapsed = now - startTime;
      const progress = elapsed / duration;
      ctx.clearRect(0, 0, w, h);

      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.982;
        p.vy = p.vy * 0.985 + 0.14;
        p.rot += p.vRot;
        p.alpha = Math.max(0, 1 - Math.pow(progress, 1.8));

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
        }
        ctx.restore();
      });

      if (elapsed < duration) {
        requestAnimationFrame(frame);
      } else {
        canvas.remove();
      }
    }

    requestAnimationFrame(frame);
  }

  window.HedefFX = {
    setSoundGetter(fn) {
      soundEnabledGetter = fn;
    },
    play: playSound,
    spawnRipple,
    launchConfetti
  };
})();
