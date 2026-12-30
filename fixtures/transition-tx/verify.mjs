import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {scenes, plans} from './scenes.mjs';

const file = name => resolve(process.env.OUT || 'out', name);
const read = name => JSON.parse(readFileSync(file(name), 'utf8'));
const code = read('code.json');
const summary = [];
for (let run = 1; run <= Number(process.env.RUNS || 3); run++) {
  const record = read(
    run === 1 ? 'records.json' : 'records-run' + run + '.json'
  );
  assert.equal(record.run, run);
  assert.deepEqual(Object.keys(record.scenes), Object.keys(scenes));
  for (const [id, s] of Object.entries(record.scenes)) {
    const {schedule} = scenes[id];
    assert.deepEqual(
      s.events.map(({t, receivedAtMs, ...e}) => e),
      schedule
    );
    for (const k of Object.keys(plans)) {
      const label = run + ' ' + id + ' ' + k;
      const tx = k === 'after';
      assert.equal(s.versions[k], '19.3.1');
      assert.deepEqual(code.scenes[id][k].props, s.props);
      const frames = s.frames.filter(f => f.changed[k]);
      const at = i =>
        frames.filter(f => f.t < s.events.at(i).t).at(-1).state[k];
      const mid = at(-1),
        end = frames.at(-1).state[k];
      const check = (actual, expected) => {
        for (const [key, v] of Object.entries(expected))
          assert.equal(actual[key], v, label + ' ' + key);
      };
      assert.deepEqual(s.mutations.at(-1).state[k], end, label);
      assert(!frames.some(f => f.state[k].fallback), label);
      const dest =
        id === 'global'
          ? 'window'
          : ['actionError', 'failure', 'cancelled'].includes(id)
            ? 'A'
            : tx && id.startsWith('firstFails')
              ? 'Button'
              : null;
      assert.deepEqual(
        s.errors[k].map(e => [e.id ?? e.destination, e.message]),
        dest ? [[dest, 'A failed']] : [],
        label
      );
      if (s.events.some(e => e.id === 'switch')) {
        check(at(3), {tab: tx ? '変更' : '会話'});
        check(end, {tab: '変更'});
      }
      switch (id) {
        case 'actions':
        case 'successTab':
          check(mid, {
            confirmedA: 0,
            confirmedB: tx ? 20 : 0,
            pendingA: true,
            pendingB: !tx,
          });
          check(end, {
            confirmedA: 2,
            confirmedB: 20,
            pendingA: false,
            pendingB: false,
          });
          if (id === 'successTab')
            check(mid, {shownA: 1, shownB: tx ? 20 : 10});
          else check(mid, {mirrorA: '', mirrorB: tx ? 'B' : ''});
          break;
        case 'failure':
        case 'actionError':
          check(mid, {pendingB: true, errorA: tx ? 'A failed' : undefined});
          check(end, {confirmedB: 20, errorA: 'A failed'});
          break;
        case 'repeat':
          check(mid, {
            confirmedB: tx ? 20 : 0,
            busy: tx ? 'A' : 'AB',
            pending: true,
          });
          check(end, {confirmedA: 2, confirmedB: 20, busy: '', pending: false});
          break;
        case 'firstFails':
        case 'firstFailsLate':
          check(mid, {
            errorButton: tx && id === 'firstFails' ? 'A failed' : undefined,
            confirmedB: tx && id === 'firstFailsLate' ? 20 : 0,
          });
          check(end, {
            errorButton: tx ? 'A failed' : undefined,
            confirmedB: 20,
          });
          break;
        case 'global':
          assert(s.errors[k][0].t < s.events.at(-1).t);
          check(end, {confirmedB: 20, confirmedA: 0});
          break;
        case 'queued':
          assert.deepEqual(
            s.calls[k].map(c => [c.id, c.base]),
            [
              ['A', 0],
              ['B', 2],
            ]
          );
          assert(s.calls[k][1].t >= s.events[3].t);
          check(mid, {pendingA: true, confirmedA: 0, mirrorA: ''});
          check(end, {confirmedA: 22, pendingA: false, mirrorA: 'B'});
          break;
        case 'cancelled':
          assert.deepEqual(
            s.calls[k].map(c => c.id),
            ['A']
          );
          check(end, {errorA: 'A failed'});
          break;
        case 'replace':
        case 'sum':
        case 'prequeued': {
          const early = tx && id !== 'prequeued';
          check(mid, {
            confirmed: early ? 20 : 0,
            shown: early ? 21 : 11,
            pendingA: true,
            pendingB: !early,
          });
          const final = id === 'replace' ? 2 : id === 'sum' ? 22 : 20;
          check(end, {
            confirmed: final,
            shown: final,
            pendingA: false,
            pendingB: false,
          });
          break;
        }
        case 'expired':
          check(mid, {confirmed: 2});
          check(end, {
            confirmed: tx ? 2 : 99,
            error: tx ? 'Transition token has expired.' : '',
          });
          break;
        case 'preview':
        case 'previewLost':
          check(mid, {
            shown: tx && id === 'previewLost' ? 1 : 2,
            pending: true,
          });
          check(end, {shown: 0, pending: false});
          break;
        case 'burst3':
        case 'burst11':
          check(mid, {
            first: 0,
            second: tx ? 2 : 0,
            last: tx && id === 'burst3' ? 3 : 0,
          });
          check(end, {first: 1, second: 2, last: s.props.count});
          break;
        default: {
          assert(s.file === 'scope');
          const early =
            ['library', 'forgot'].includes(id) || (tx && id === 'fresh');
          check(mid, {confirmed: early ? 2 : 0, pending: true});
          check(end, {confirmed: 2, pending: false});
        }
      }
      if (id === 'successTab') {
        const time = (key, value) =>
          frames.find(f => f.state[k][key] === value).t;
        summary.push({
          run,
          plan: k,
          tabClickMs: s.events[2].t,
          tabShownMs: time('tab', '変更'),
          replyBMs: s.events[3].t,
          confirmedBMs: time('confirmedB', 20),
          replyAMs: s.events[4].t,
          confirmedAMs: time('confirmedA', 2),
        });
      }
    }
  }
}
writeFileSync(file('timings.json'), JSON.stringify(summary, null, 2) + '\n');
console.table(summary);
