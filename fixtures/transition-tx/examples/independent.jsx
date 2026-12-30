import {useState, useOptimistic, useTransition} from 'react';
import {Boundary, Tabs, save} from './common';

function Stock({id}) {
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

  return (
    <section>
      <button id={id} onClick={send}>
        保存{id}
      </button>
      確定<output id={'confirmed' + id}>{stock}</output>
      表示<output id={'shown' + id}>{shown}</output>
      保存中<output id={'pending' + id}>{String(pending)}</output>
    </section>
  );
}

export default function Screen() {
  return (
    <>
      <Boundary id="A">
        <Stock id="A" />
      </Boundary>
      <Boundary id="B">
        <Stock id="B" />
      </Boundary>
      <Tabs />
    </>
  );
}
