import {useOptimistic, useTransition} from 'react';
import {save} from './common';

export default function Screen({forget}) {
  const [shown, preview] = useOptimistic(0);
  const [pending, start] = useTransition();
  function send() {
    start(async tx => {
      preview(1);
      await save('A');
      if (forget) preview(2);
      else tx.run(() => preview(2));
      await save('finish');
    });
  }
  return (
    <>
      <button id="A" onClick={send}>
        保存
      </button>
      表示<output id="shown">{shown}</output>
      保存中<output id="pending">{String(pending)}</output>
    </>
  );
}
