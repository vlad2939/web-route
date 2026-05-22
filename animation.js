/**
 * Modul mic și izolat pentru animația markerului pe traseu.
 * Primește coordonate Leaflet [lat, lng] și expune metode simple:
 * play, pause, stop, setSpeed și jumpTo.
 */
class RouteAnimator {
  constructor(options) {
    this.coords = options.coords || [];
    this.marker = options.marker;
    this.onFrame = options.onFrame || function () {};
    this.onStateChange = options.onStateChange || function () {};
    this.onStop = options.onStop || function () {};
    this.onReachIndex = options.onReachIndex || function () {};
    this.speed = options.speed || 8;
    this.progress = 0;
    this.running = false;
    this.lastTimestamp = null;
    this.lastRoundedIndex = -1;
    this.rafId = null;
  }

  setRoute(coords) {
    this.coords = coords || [];
    this.stop();
  }

  setSpeed(speed) {
    this.speed = Math.max(1, Number(speed) || 1);
  }

  jumpTo(index) {
    if (!this.coords.length) {
      return;
    }

    this.progress = Math.min(Math.max(index, 0), this.coords.length - 1);
    this.lastRoundedIndex = Math.round(this.progress);
    this.marker.setLatLng(this.coords[this.lastRoundedIndex]);
    this.onFrame(this.progress, this.coords.length);
  }

  play() {
    if (this.running || this.coords.length < 2) {
      return;
    }

    if (this.progress >= this.coords.length - 1) {
      this.progress = 0;
      this.lastRoundedIndex = -1;
    }

    this.running = true;
    this.lastTimestamp = null;
    this.onStateChange("playing");
    this.rafId = requestAnimationFrame((time) => this.tick(time));
  }

  pause() {
    const wasRunning = this.running;
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (wasRunning) {
      this.onStateChange("paused");
    }
  }

  stop() {
    this.pause();
    this.progress = 0;
    this.lastRoundedIndex = -1;
    if (this.coords.length && this.marker) {
      this.marker.setLatLng(this.coords[0]);
    }
    this.onFrame(this.progress, this.coords.length || 1);
    this.onStateChange("stopped");
    this.onStop();
  }

  tick(timestamp) {
    if (!this.running) {
      return;
    }

    if (!this.lastTimestamp) {
      this.lastTimestamp = timestamp;
    }

    const deltaSeconds = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const previousProgress = this.progress;
    this.progress += deltaSeconds * this.speed;

    if (this.progress >= this.coords.length - 1) {
      this.progress = this.coords.length - 1;
      this.running = false;
    }

    const shouldPause = this.updateMarker(previousProgress, this.progress) === false;
    this.onFrame(this.progress, this.coords.length);

    if (shouldPause) {
      this.pause();
      return;
    }

    if (this.running) {
      this.rafId = requestAnimationFrame((time) => this.tick(time));
    } else {
      this.onStateChange("stopped");
      this.onStop();
    }
  }

  updateMarker(previousProgress, currentProgress) {
    const lower = Math.floor(this.progress);
    const upper = Math.min(lower + 1, this.coords.length - 1);
    const ratio = this.progress - lower;
    const start = this.coords[lower];
    const end = this.coords[upper];
    const lat = start[0] + (end[0] - start[0]) * ratio;
    const lng = start[1] + (end[1] - start[1]) * ratio;

    this.marker.setLatLng([lat, lng]);

    const previousIndex = Math.floor(previousProgress);
    const currentIndex = Math.ceil(currentProgress);
    if (currentIndex !== this.lastRoundedIndex) {
      this.lastRoundedIndex = currentIndex;
      return this.onReachIndex(currentIndex, previousIndex, previousProgress, currentProgress);
    }

    return true;
  }
}
