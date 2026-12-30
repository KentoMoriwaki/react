import {useState, useTransition, useOptimistic} from 'react';
import {save} from './common';

function Button({id, setStock, add, mode}) {
  const [pending, start] = useTransition();
  function send() {
    start(async tx => {
      add(id === 'A' ? 1 : 10);
      if (mode === 'before') setStock(id === 'A' ? 2 : 20);
      const saved = await save(id);
      if (mode === 'replace') tx.run(() => setStock(saved));
      if (mode === 'sum') tx.run(() => setStock(n => n + saved));
    });
  }
  return (
    <>
      <button id={id} onClick={send}>
        保存{id}
      </button>
      保存中<output id={'pending' + id}>{String(pending)}</output>
    </>
  );
}

export default function Screen({mode}) {
  const [stock, setStock] = useState(0);
  const [shown, add] = useOptimistic(stock, (n, step) => n + step);
  return (
    <>
      確定<output id="confirmed">{stock}</output>
      表示<output id="shown">{shown}</output>
      <Button id="A" {...{setStock, add, mode}} />
      <Button id="B" {...{setStock, add, mode}} />
    </>
  );
}
