// Both renderers run in separate realms with the same clock and response gates.
export async function capture({bundles, schedule}) {
  const keys = Object.keys(bundles);
  const map = fn => Object.fromEntries(keys.map(k => [k, fn(k)]));
  const frames = [],
    mutations = [],
    events = [],
    gates = new Map();
  const calls = map(() => []),
    errors = map(() => []);
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  let start,
    active = true;
  const now = () => Math.round((performance.now() - start) * 1000) / 1000;
  const children = map(k => {
    const frame = document.createElement('iframe');
    frame.width = 480;
    frame.height = 250;
    document.body.appendChild(frame);
    const win = frame.contentWindow;
    const doc = win.document;
    doc.body.innerHTML = '<main></main>';
    const root = doc.querySelector('main');
    win.transport = {
      save(id, base) {
        if (!gates.has(id))
          gates.set(id, {...Promise.withResolvers(), seen: new Set()});
        const gate = gates.get(id);
        if (gate.seen.has(k)) throw Error('duplicate ' + id);
        gate.seen.add(k);
        calls[k].push({t: now(), kind: 'save', id, base: base ?? null});
        return gate.promise.then(value => structuredClone(value));
      },
      caught(error, info) {
        errors[k].push({
          t: now(),
          destination: 'boundary',
          id: info.errorBoundary.props.id,
          message: error.message,
        });
      },
    };
    win.addEventListener('error', e => {
      errors[k].push({
        t: now(),
        destination: 'window',
        message: e.error?.message ?? e.message,
      });
      e.preventDefault();
    });
    const script = doc.createElement('script');
    script.textContent = bundles[k];
    doc.head.appendChild(script);
    return {win, doc, root};
  });
  const versions = map(k => children[k].win.reactVersion);
  for (
    let i = 0;
    i < 100 && !keys.every(k => children[k].root.querySelector('button'));
    i++
  )
    await sleep(10);
  function snapshot(k) {
    const root = children[k].root;
    const fields = {};
    for (const out of root.querySelectorAll('output')) {
      const v = out.textContent;
      fields[out.id] =
        v === 'true' || v === 'false'
          ? v === 'true'
          : /^\d+$/.test(v)
            ? Number(v)
            : v;
    }
    fields.fallback = !!root.querySelector('#fallback');
    return fields;
  }
  function track(list) {
    const t = list.length ? now() : 0;
    const state = map(snapshot);
    const prev = list.at(-1)?.state;
    const changed = map(
      k => JSON.stringify(state[k]) !== JSON.stringify(prev?.[k])
    );
    if (Object.values(changed).some(Boolean))
      list.push({
        t,
        state,
        html: map(k => children[k].root.innerHTML),
        changed,
      });
  }
  const obs = new MutationObserver(() => track(mutations));
  keys.forEach(k =>
    obs.observe(children[k].root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    })
  );
  function cam() {
    if (active) {
      track(frames);
      requestAnimationFrame(cam);
    }
  }
  await new Promise(requestAnimationFrame);
  start = performance.now();
  track(mutations);
  cam();
  for (const item of schedule) {
    const target = start + item.targetMs;
    while (performance.now() < target) await sleep(target - performance.now());
    const event = {...item, t: now()};
    if (item.kind === 'click') {
      event.receivedAtMs = map(k => {
        const t = now();
        children[k].doc.getElementById(item.id).click();
        return t;
      });
    } else {
      const gate = gates.get(item.id);
      if (gate?.seen.size !== keys.length)
        throw Error('missing request ' + item.id);
      gate.resolve(item.response);
      gates.delete(item.id);
    }
    events.push(event);
  }
  await sleep(300);
  active = false;
  obs.disconnect();
  if (gates.size) throw Error('unresolved requests');
  return {
    versions,
    durationMs: now(),
    events,
    calls,
    errors,
    frames,
    mutations,
  };
}
