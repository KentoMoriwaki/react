# 保存 B は A を待たずに表示できるか

**できた。** React 19.3.1 の内部で、操作を識別する情報を更新時に渡し、描画時もその操作の完了だけを待つようにした。別々の在庫を保存中にタブを切り替えると、タブ → B → A の順に反映された。ただし、同じ state に両方の更新が積まれた場合や、lane が足りない場合にはまた一緒に待つ。

[React 本体だけの差分](https://github.com/KentoMoriwaki/react/commit/feba3b1f9ca7a8a6d174ce6fdf6e3576c9151055) は `v19.3.1`（`61aa00df82`）の直後の 1 コミット。以下はクライアントで仕組みを調べる実験で、互換性を保つ変更ではない。

## 最初に見る画面 — successTab

[利用側のコード](examples/independent.jsx) では A と B がそれぞれ同じ Stock コンポーネントを持つ。タブも同じ React root にある。

```jsx
const [stock, setStock] = useState(0);
const [shown, preview] = useOptimistic(stock);
const [pending, start] = useTransition();

function send() {
  start(async tx => {
    preview(id === 'A' ? 1 : 10);
    const saved = await save(id);
    tx.run(() => setStock(saved));
  });
}
```

変更前は引数なしの `async () =>` で始め、最後の行を `startTransition(() => setStock(saved))` とした。タブは両方とも `startTransition(() => setTab('変更'))`。同じクリックと同じ模擬応答を与えた 1 回目の記録で、時刻の単位は開始からの ms。

| 操作・応答 | 発生時刻 | 19.3.1 で反映 | tx 版で反映 |
| --- | ---: | ---: | ---: |
| A を押す → 仮表示 1 | 83.9 | 92.8 | 92.8 |
| B を押す → 仮表示 10 | 214.6 | 223.6 | 223.6 |
| タブを押す → 変更 | 335.2 | 823.6 | 340.4 |
| B が 20 を返す → 確定 | 480.0 | 823.6 | 490.3 |
| A が 2 を返す → 確定 | 808.3 | 823.6 | 823.6 |

490.3 ms の tx 版では B は確定 20・表示 20・pending=false。A は確定 0・表示 1・pending=true のまま。変更前はどちらも仮表示中で、まだ「会話」タブだった。通信開始は両版とも A、B の順。差が出たのは応答を画面に反映できる時点。

## なぜ分かれるか

lane は React が「今回どの更新を描画するか」を選ぶためのビット。A と B を区別しても、同じビットに入れたり、描画が同じ Promise を待ったりすれば分かれない。

1. **どの操作が呼んだか。** [startTransition](../../packages/react/src/ReactStartTransition.js#L47) と [useTransition の start](../../packages/react-reconciler/src/ReactFiberHooks.js#L3040) は既存の Transition オブジェクトを作る。その参照を ID として使う。[tx.run](../../packages/shared/ReactTransitionScope.js#L17) はその参照を `ReactSharedInternals.T` に戻し、関数から抜けると `finally` で元に戻す。await 中にグローバルを占有しない。
2. **どの更新を一緒に描くか。** [requestTransitionLane](../../packages/react-reconciler/src/ReactFiberRootScheduler.js#L699) は以前、同じイベントか実行中の Action の lane を再利用した。今回はレンダラーごとの WeakMap で外側の Transition に lane を割り当てる。同期的な入れ子は親と共有し、別のトップレベル呼び出しは同じクリック内でも分ける。await 後に新しく start すると親が見えない。ここで tx が効く。
3. **何を待つか。** [ReactFiberAsyncAction](../../packages/react-reconciler/src/ReactFiberAsyncAction.js#L43) の全体で 1 組だった残数・待機用 thenable・通知先を lane ごとの Map にした。同じ lane の残数が 0 なら、成功でも失敗でも待機解除。[Hook](../../packages/react-reconciler/src/ReactFiberHooks.js#L1379) と [class・root](../../packages/react-reconciler/src/ReactFiberClassUpdateQueue.js#L460) は実際に読んだ更新の lane で待ち先を引く。仮表示を外すときは `revertLane` を引く。B の描画が A の更新を読まなければ、A で止まらない。
4. **連打しても pending と失敗を消さない。** [finish](../../packages/react-reconciler/src/ReactFiberHooks.js#L3080) も変更した。同じ useTransition の完了更新同士を結合せず、各回の一時的な true を個別に外す。成功時はほかの値を維持し、失敗時はその更新を処理したところで理由を throw する。最後の完了値だけを読むと、先の reject が後の成功に隠れる。この修正は ID の伝搬とは別の判断。
5. **順番待ちの Action。** [useActionState](../../packages/react-reconciler/src/ReactFiberHooks.js#L2090) は dispatch 時の「transition かどうか」という真偽値を、実際の Transition 参照に変更した。順番が来たらそれを復元し、クライアントの Action に第 3 引数として tx を渡す。dispatch 元が同期で終了しても、Action 自身の tx はその返り値が決着するまで使える。

## 連打とエラーの届き先

| 記録名 | 変更前 | tx 版 |
| --- | --- | --- |
| failure / actionError | A が先に失敗しても B の完了時に A 側の境界が表示 | B が保存中に A 側の境界が表示。B は後で成功 |
| repeat | 同じボタンの仮表示 AB が最後にまとめて消える | B が先に確定し、仮表示は AB → A → 空。pending は最後まで true |
| firstFails / firstFailsLate | 同じボタンの 1 回目だけ失敗。応答順を逆にしても境界・window とも通知なし | どちらの応答順でも 1 回目の失敗がボタンの境界へ。2 回目の確定値は 20 |
| global | 単独の React.startTransition は window の error へ | 同じ。コンポーネントを囲った境界には入らない |
| actions | 別の useActionState もまとめて確定 | B の値・処理名・pending が先に切り替わる |
| queued | 同じ useActionState は直列。A の結果 2 を B に渡し最後に 22 | 同じ。無関係なタブは先に切り替わる |
| cancelled | 同じキューで A が失敗すると B は呼ばれない | 同じ。[onActionError](../../packages/react-reconciler/src/ReactFiberHooks.js#L2266) が残りも失敗扱いにする |

[連打の例](examples/repeat.jsx) では 1 つの Hook が返す pending は「どれかが進行中」の 1 ビット。個別の pending が必要ならボタンを分けるか、ID 別に管理する。エラーの宛先も Hook を持つコンポーネントの境界。失敗時はボタンごと消える。B の結果が残るのは確定値を境界の外の親に置いたため。境界内のローカル state の存続や、失敗全件の収集は保証しない。

## 同じ state に書いたとき

[shared.jsx](examples/shared.jsx) で A は +1、B は +10 を仮表示する。サーバーの返事は先に B が 20、後に A が 2。両方押すと表示は 11。

| 記録名と更新式 | B 応答後の確定 / 表示（変更前） | B 応答後の確定 / 表示（tx） | 最終値（両版） |
| --- | --- | --- | --- |
| replace・返事のたびに setStock(saved) | 0 / 11 | 20 / 21 | 2 |
| sum・返事のたびに setStock(n => n + saved) | 0 / 11 | 20 / 21 | 22 |
| prequeued・待つ前に A=2、B=20 を登録 | 0 / 11 | 0 / 11 | 20 |

上 2 行では、B の返事の時点で A の通常の更新はまだキューに存在しない。B の確定値 20 に A の仮表示 +1 だけが載る。置換では遅い A が B を上書きする。最後に押した操作を勝たせるには別に版番号や応答の採用条件が要る。

下の行では同じキューに未完の A と B が並ぶ。元からある [entangleTransitionUpdate](../../packages/react-reconciler/src/ReactFiberHooks.js#L3769) が lane を結合するため両方を待ち、登録順に適用する。この規則は残した。

## tx を渡せないとき

[scope.jsx](examples/scope.jsx) は最初の通信後に 2 を設定し、さらにもう一つの通信を待つ。途中で 2 が見えるかを調べた。いずれも最後は 2、途中の pending は true。

| 記録名 | 最初の応答後の書き方 | 途中の値（変更前 → tx） |
| --- | --- | --- |
| explicit | tx.run で更新 | 0 → 0 |
| forgot | 直接 setStock | 2 → 2 |
| fresh | 新しい startTransition で更新 | 0 → 2 |
| library | ライブラリ呼び出し全体を包む。内部がさらに await | 2 → 2 |
| wrapped | 渡す関数を value => tx.run(() => setStock(value)) にする | 0 → 0 |

- **preview / previewLost** — await 後に仮表示を 1 から 2 へ進めた。tx があれば 2 が残る。忘れた場合、変更前は 2 を維持したが、tx 版の初回では DOM が 344.7 ms に 2、345.6 ms に 1 へ戻り、フレームでは 2 を観測できなかった。開発版では警告も出る。
- **expired** — 完了後の再使用は例外にした。呼び出し側で捕まえて文言を表示し、在庫は 2 のまま。変更前の例は毎回新しい transition を作るため 99 に変わる。期限は同期 return・throw または返した thenable の決着を React が観測した時点。DOM 反映時刻とは異なる。run 内で始めただけの非同期処理の終了までは追跡しない。
- **burst3 / burst11** — 同じクリックで 3 件は分離できた。[通常の更新用 lane](../../packages/react-reconciler/src/ReactFiberLane.js#L80) は 10 本。未完の Action が使うビットを飛ばし、一周すると共有する。11 件目が最初に返っても 1 件目と同時に表示された。Promise 決着後も Suspense 等で未コミットの lane まで予約する実装ではない。

## AsyncContext が補う部分

[TC39 の Async Context 提案](https://github.com/tc39/proposal-async-context#propagation) のように await 前の文脈を再開時にも読めて、React が更新時にそこから Transition を取得する設計なら、forgot や library でも利用側が tx を引き回さずに帰属を判定できる。独自キューで後からまとめて呼ぶ場合などは、登録時の文脈を保存・復元する対応が必要になる。ここは設計上の比較で、AsyncContext 版を実装して計測したわけではない。

帰属が分かっても、どの更新を一緒に描くか、遅い応答を採用するか、何をもって終了とするか、キャンセル、共有キューの直列化、境界の配置、lane の再利用は別に決める必要がある。今回の tx も自動ロールバックや通信の取り消しはしない。

## 既存テストで変わったこと

タグと本体変更コミットをそれぞれ展開し、同じ依存関係で `yarn test-stable --maxWorkers=5` を実行した（development、全 325 スイート）。既存テストは無変更。[集計と失敗したテスト名](data/tests.json) も参照。

| 版 | 成功 | 失敗 | skip | スナップショット成功 |
| --- | ---: | ---: | ---: | ---: |
| 19.3.1 | 6950 | 0 | 23 | 291 |
| tx | 6935 | 15 | 23 | 291 |

- [ReactAsyncActions](../../packages/react-reconciler/src/__tests__/ReactAsyncActions-test.js) で 8 件。await 後の新しい startTransition が外側と結合しないため、本来まとめて描いていた更新を先に試したり、仮表示を外した直後に古い確定値をもう一度描いたりする。await 後に直接行う仮更新は警告が出て早く戻る。範囲外の仮更新と直後の start も同一イベントという理由では合流しない。レンダーログの差だけで、必ず人にちらつきが見えるとは言えない。
- [ReactDOMForm](../../packages/react-dom/src/__tests__/ReactDOMForm-test.js) で 7 件。うち 5 件は送信・reset と、await 後の別 transition で行う画面更新が分かれる。後者が Suspense で止まっていても pending が消えたり、未制御入力が古い値に戻ったりする。残り 2 件は preventDefault した submit で [React が補うフォームの pending](../../packages/react-dom-bindings/src/events/plugins/FormActionEventPlugin.js) が、イベント内で利用者が始めた操作と別になる。pending が短くなり、ログに余分な描画が出た。

この実験は全 startTransition の挙動を変える。コールバックの追加引数も互換性に影響する。特に useActionState の第 3 引数はローカルの関数で、Server Function へそのまま送れる設計ではない。フォームの自動処理、外部の TypeScript 型定義、実験チャンネル固有の表示・計測機能への対応は含めていない。Flow 全体や他のリリースチャンネルは検証していない。

## 記録を読む

[records.json](data/records.json) は 1 回目の全 23 ケース。[2 回目](data/records-run2.json)・[3 回目](data/records-run3.json) とも時刻を混ぜず保存し、[timings.json](data/timings.json) に successTab の時刻を抜き出した。[code.json](data/code.json) の `scenes[id][before または after].source` が実行した JSX。`props` がケースごとの引数で、共通部分は `files["examples/common.jsx"]` にある。file は共通の変換元を示す。変更前の JSX は record.mjs が実行時に生成するので、比較には source を使う。同じファイルを使うケースは props を見て分岐を選べる。

- `scenes[id].number / title / events / calls / errors` に番号、題名、操作と応答、実際の呼び出し、エラーの宛先が入る。エラーの id は境界の名前。global の window エラーは記録後に既定の処理を抑止した。
- `frames[].t / state / html / changed` は requestAnimationFrame で観測した DOM の変化。state 以下の before と after を同時刻で比較する。境界の表示で消えた項目はキーごと消える。`mutations` は MutationObserver で見た中間変化。どちらも実際のディスプレイの発光時刻や React の全 render 回数を示すものではない。
- UM890、Chrome 157.0.8103.50、production ビルド。別 iframe に各版を置き、親の performance.now を共用した。クリックは順次送信し `receivedAtMs` に個々の時刻を保存。モック通信は 1 つの Promise を解決し同じ返事のコピーを各版に渡した。計測対象は処理速度よりも待つ順番。実サーバーへの書き込みや競合制御は含まない。

## 再実行

記録の検証だけなら、このディレクトリで `OUT=data node verify.mjs`。再計測には Node 20.19.0、Yarn 1.22.22、Java 21、Chrome を使用した。タグと実験ブランチを別ディレクトリに用意し、両方のルートで以下を実行する。

```sh
yarn install --frozen-lockfile --ignore-scripts
RELEASE_CHANNEL=stable node scripts/rollup/build.js react/index,react/jsx-runtime,react-dom/index,react-dom/client,scheduler/index --type=NODE_PROD
yarn test-stable --maxWorkers=5
```

実験ブランチの fixtures/transition-tx で実行する。BEFORE はタグ側に合わせる。LAB は録画用の依存パッケージがあるディレクトリ。結果は out に出る。

```sh
export BEFORE=/path/to/v19.3.1/build/node_modules
export LAB="$(mktemp -d)"
npm install --prefix "$LAB" esbuild@0.28.2 playwright-core@1.66.1
node record.mjs
node verify.mjs
```
