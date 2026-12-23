// Cross-platform mobile haptic feedback:
// - Android / Vibration API: graded pulse durations & patterns via navigator.vibrate()
// - iOS Safari (17.4+ / 18+): native Taptic Engine tap via hidden <input type="checkbox" switch>

class HapticsEngine {
  constructor() {
    this.canVibrate =
      typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    this.isIOS =
      typeof navigator !== 'undefined' &&
      (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    this._iosLabel = null;
    this._interacted = false;

    if (typeof window !== 'undefined') {
      const markActive = () => {
        this._interacted = true;
      };
      window.addEventListener('pointerdown', markActive, { once: true, passive: true });
      window.addEventListener('keydown', markActive, { once: true, passive: true });
    }
  }

  _canFireVibration() {
    if (this._interacted) return true;
    return Boolean(typeof navigator !== 'undefined' && navigator.userActivation && navigator.userActivation.hasBeenActive);
  }

  _ensureIOSSwitch() {
    if (!this.isIOS || this._iosLabel || typeof document === 'undefined' || !document.body) {
      return this._iosLabel;
    }
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText =
      'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;opacity:0.001;pointer-events:none;overflow:hidden;';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    input.setAttribute('aria-hidden', 'true');

    label.appendChild(input);
    document.body.appendChild(label);
    this._iosLabel = label;
    return label;
  }

  _pulse(pattern, allowIOSGesture = false) {
    if (this.canVibrate) {
      if (!this._canFireVibration()) return;
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore browser vibration restrictions
      }
      return;
    }
    if (allowIOSGesture && this.isIOS) {
      const label = this._ensureIOSSwitch();
      if (label) {
        try {
          label.click();
        } catch {
          // Ignore Safari restriction outside direct gesture
        }
      }
    }
  }

  // User-gesture events (work on both iOS Taptic Engine & Android!)
  squintStart() {
    this._pulse(8, true);
  }

  throwSnap() {
    this._pulse(14, true);
  }

  tap() {
    this._pulse(7, true);
  }

  // Gameplay feedback events (Android Vibration API graded patterns)
  focusLock() {
    this._pulse(9, false);
  }

  hit(isBig = false) {
    this._pulse(isBig ? [14, 34, 24] : 16, false);
  }

  miss() {
    this._pulse(11, false);
  }

  penalty() {
    this._pulse([26, 36, 42], false);
  }

  hiccup() {
    this._pulse([9, 42, 11], false);
  }

  drink() {
    this._pulse([10, 210, 12, 220, 14], true);
  }

  shotSlam() {
    this._pulse([10, 140, 48, 45, 22], true);
  }

  bullseye() {
    this._pulse([18, 35, 24, 35, 42], false);
  }
}

export const haptics = new HapticsEngine();
