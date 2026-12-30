export const plans = {before: 'React 19.3.1', after: 'React 19.3.1 + tx'};
const click = (targetMs, id) => ({targetMs, kind: 'click', id});
const reply = (targetMs, id, ok = true) => ({
  targetMs,
  kind: 'saveReply',
  id,
  response: ok ? {ok, value: id === 'A' ? 2 : 20} : {ok, error: id + ' failed'},
});
const A = click(80, 'A'),
  B = click(210, 'B'),
  tab = click(335, 'switch');
const fast = reply(480, 'B'),
  slow = reply(805, 'A'),
  fail = reply(480, 'A', false),
  last = reply(805, 'B');
const twice = [click(80, 'send'), click(210, 'send')];
const scopes = [A, reply(340, 'A'), reply(700, 'finish')];
const scenes = {};
function add(id, title, file, schedule, props = {}) {
  scenes[id] = {
    number: Object.keys(scenes).length + 1,
    title,
    file,
    props,
    schedule,
  };
}
add('successTab', '保存A、保存B、タブ切替の順に開始', 'independent', [
  A,
  B,
  tab,
  fast,
  slow,
]);
add('failure', 'Aだけ失敗、Bはまだ通信中', 'independent', [
  A,
  B,
  tab,
  fail,
  last,
]);
add('repeat', '同じボタンを連打、Bが先に成功', 'repeat', [
  ...twice,
  fast,
  slow,
]);
add('firstFails', '同じボタンを連打、Aだけ先に失敗', 'repeat', [
  ...twice,
  fail,
  last,
]);
add('firstFailsLate', '同じボタンを連打、Bが成功後にAが失敗', 'repeat', [
  ...twice,
  fast,
  reply(805, 'A', false),
]);
add('global', '単独のstartTransitionでAだけ失敗', 'global', [A, B, fail, last]);
add('actions', '別々のuseActionState', 'action', [A, B, tab, fast, slow]);
add('actionError', '別々のuseActionState、Aだけ失敗', 'action', [
  A,
  B,
  tab,
  fail,
  last,
]);
add(
  'queued',
  '同じuseActionStateへ2件',
  'action',
  [A, B, tab, reply(480, 'A'), last],
  {shared: true}
);
add(
  'cancelled',
  '同じuseActionStateで先頭が失敗',
  'action',
  [A, B, tab, fail],
  {shared: true}
);
for (const [mode, title] of Object.entries({
  replace: '返答の順に同じstateを置換',
  sum: '返答の順に同じstateへ加算',
  before: '両方とも通信開始前に同じstateを置換',
}))
  add(
    mode === 'before' ? 'prequeued' : mode,
    title,
    'shared',
    [A, B, fast, slow],
    {mode}
  );
for (const [mode, title] of Object.entries({
  explicit: '中間値をtx.runで更新',
  forgot: 'await後にtxを忘れる',
  fresh: 'await後に新しいtransitionを開始',
  library: 'tx.run内のライブラリがさらにawait',
  wrapped: 'ライブラリに渡す更新関数を包む',
}))
  add(mode, title, 'scope', scopes, {mode});
add('expired', '完了後に同じ更新関数を使う', 'late', [
  A,
  reply(340, 'A'),
  click(700, 'late'),
]);
add('preview', 'await後にも仮表示を更新', 'preview', scopes, {forget: false});
add('previewLost', '仮表示の更新でtxを忘れる', 'preview', scopes, {
  forget: true,
});
for (const count of [3, 11]) {
  add(
    'burst' + count,
    '同じクリックで' + count + '件開始',
    'burst',
    [
      click(80, 'burst'),
      reply(310, String(count)),
      reply(480, '2'),
      ...Array.from({length: count - 3}, (_, i) =>
        reply(580 + i * 10, String(i + 3))
      ),
      reply(805, '1'),
    ],
    {count}
  );
}
export {scenes};
