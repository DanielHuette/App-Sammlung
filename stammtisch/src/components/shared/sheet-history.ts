interface Entry {
  id: string;
  onBack: () => void;
}

const GUARD = 'stammtisch-blatt';
const stack: Entry[] = [];
let listening = false;
let expectedPop = false;
let restoreUrl: string | null = null;

function onGuard(): boolean {
  return (history.state as Record<string, unknown> | null)?.[GUARD] === true;
}

function pushGuard(): void {
  history.pushState({ [GUARD]: true }, '');
}

function onPop(): void {
  if (expectedPop) {
    expectedPop = false;
    if (restoreUrl && restoreUrl !== location.href) history.replaceState(history.state, '', restoreUrl);
    restoreUrl = null;
    return;
  }
  const top = stack.pop();
  if (!top) return;
  top.onBack();
  if (stack.length > 0) pushGuard();
}

function releaseGuardLater(): void {
  setTimeout(() => {
    if (stack.length > 0 || !onGuard()) return;
    expectedPop = true;
    restoreUrl = location.href;
    history.back();
  }, 0);
}

export function pushSheet(id: string, onBack: () => void): () => void {
  if (!listening) {
    window.addEventListener('popstate', onPop);
    listening = true;
  }
  if (stack.length === 0 && !onGuard()) pushGuard();
  stack.push({ id, onBack });
  return () => {
    const index = stack.findIndex((entry) => entry.id === id);
    if (index !== -1) stack.splice(index, 1);
    if (stack.length === 0) releaseGuardLater();
  };
}

let sequence = 0;

export function nextSheetLayer(): number {
  if (stack.length === 0) sequence = 0;
  sequence += 1;
  return 40 + sequence * 2;
}
