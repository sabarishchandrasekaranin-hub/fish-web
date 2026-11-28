export function startIntroSequence({ readiness, onComplete, minimumMs = 1750, maximumMs = 4600 }) {
  let finished = false;
  let minTimer;
  let maxTimer;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(minTimer);
    clearTimeout(maxTimer);
    onComplete();
  };

  const minimum = new Promise((resolve) => {
    minTimer = setTimeout(resolve, minimumMs);
  });
  maxTimer = setTimeout(finish, maximumMs);
  void Promise.allSettled([Promise.resolve(readiness), minimum]).then(finish);

  return () => {
    finished = true;
    clearTimeout(minTimer);
    clearTimeout(maxTimer);
  };
}
