const SCHLUESSEL = 'stammtisch.erklaerung';

function gesehen(): boolean {
  try {
    return localStorage.getItem(SCHLUESSEL) === 'gesehen';
  } catch {
    return false;
  }
}

function merken(): void {
  try {
    localStorage.setItem(SCHLUESSEL, 'gesehen');
  } catch (e) {
    console.warn('Erklärung nicht als gesehen speicherbar', e);
  }
}

export const erklaerung = new (class {
  offen = $state(false);

  beimStart(): void {
    if (!gesehen()) this.offen = true;
  }

  oeffnen(): void {
    this.offen = true;
  }

  schliessen(): void {
    merken();
    this.offen = false;
  }
})();
